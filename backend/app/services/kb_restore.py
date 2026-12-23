"""Knowledge Base on the company's OWN accounts: the name tag, and finding what is already there.

When a company leaves its own AWS and Pinecone for Hi & Hello Managed Services, nothing in its accounts is deleted and we keep none of
its records or keys (PRD 3.94). If it comes back and enters the same accounts, this module finds what is still there.

  * Name tag. A collection's name exists only in our database, so while the company is on its own accounts we also write a small file
    `voiceai-kb-documents/tenant_<last 6>/collections/<collection id>.json` into ITS bucket (name, client, created, deleted). It holds no
    key and no file content. It is written when a collection is created, moved to the recycle bin or restored from it, and removed when
    the collection is deleted from the recycle bin. Best effort: a failure is logged and never stops the request.
  * Scan (read only). Lists the tags, the files under `.../files/` and each tagged collection's records in the company's Pinecone index,
    and reports what is there and not in the app yet. It never writes to the company's accounts.
  * Restore. Writes OUR rows again (collections with their old id, so the Pinecone namespace still matches; documents with their old id,
    so the file and the records still match). Names come from the tags. Agent links are not restored.
"""

import json
import logging
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.kbcache import admin as kb_cache
from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.services import audit, s3_storage, tenant_folder, vector_store
from app.services.tenancy import Context, stamp_new

logger = logging.getLogger("kb_restore")

TAGS = "collections"
_FILE_KEY = re.compile(r"^(?P<id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})_(?P<name>.+)$")
_MAX_TAGS = 500  # a company has a handful of collections; this only stops a bucket with a huge look-alike folder from being read


def _tag_prefix(tenant_id: uuid.UUID) -> str:
    return f"{tenant_folder.kb_folder(tenant_id)}/{TAGS}/"


def tag_key(tenant_id: uuid.UUID, collection_id: uuid.UUID) -> str:
    return f"{_tag_prefix(tenant_id)}{collection_id}.json"


def _on_own_accounts(tenant_id: uuid.UUID) -> bool:
    return s3_storage.kb_uses_tenant_storage(tenant_id)


def write_tag(tenant_id: uuid.UUID, collection: KnowledgeBase) -> None:
    """Writes or updates the name tag in the company's own bucket. Nothing happens on Managed Services. Never raises."""
    try:
        if not _on_own_accounts(tenant_id):
            return
        body = {
            "version": 1,
            "id": str(collection.id),
            "name": collection.name,
            "client": collection.client,
            "createdAt": collection.created_at.isoformat() if collection.created_at else None,
            "deletedAt": collection.deleted_at.isoformat() if collection.deleted_at else None,
        }
        s3_storage.put_kb_bytes(tag_key(tenant_id, collection.id), json.dumps(body).encode("utf-8"), tenant_id=tenant_id, content_type="application/json")
    except Exception:  # noqa: BLE001
        logger.exception("KB_NAME_TAG_WRITE_FAILED collection=%s", getattr(collection, "id", None))


def remove_tag(tenant_id: uuid.UUID, collection_id: uuid.UUID) -> None:
    """Removes the name tag (the collection was deleted from the recycle bin). Nothing happens on Managed Services. Never raises."""
    try:
        if _on_own_accounts(tenant_id):
            s3_storage.delete_kb_object(tag_key(tenant_id, collection_id), tenant_id=tenant_id)
    except Exception:  # noqa: BLE001
        logger.exception("KB_NAME_TAG_REMOVE_FAILED collection=%s", collection_id)


@dataclass
class FoundDocument:
    id: uuid.UUID
    filename: str
    size_bytes: int
    key: str


@dataclass
class FoundCollection:
    id: uuid.UUID
    name: str
    client: str
    deleted_at: datetime | None
    created_at: datetime | None
    documents: list[FoundDocument] = field(default_factory=list)


@dataclass
class Scan:
    collections: list[FoundCollection] = field(default_factory=list)  # not in the app yet (or with documents missing in the app)
    unmatched_files: int = 0  # files in the company's bucket that no tagged collection's records point at

    @property
    def document_count(self) -> int:
        return sum(len(c.documents) for c in self.collections)


def _parse_time(value) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _read_tags(tenant_id: uuid.UUID) -> list[dict]:
    tags: list[dict] = []
    for key, _size in s3_storage.list_kb_objects(_tag_prefix(tenant_id), tenant_id=tenant_id):
        if not key.endswith(".json") or len(tags) >= _MAX_TAGS:
            continue
        stem = key.rsplit("/", 1)[-1][: -len(".json")]
        try:
            collection_id = uuid.UUID(stem)
            raw = s3_storage.get_kb_bytes(key, tenant_id=tenant_id)
            data = json.loads(raw.decode("utf-8")) if raw else None
        except (ValueError, UnicodeDecodeError):
            continue  # not one of ours
        if not isinstance(data, dict) or data.get("id") != str(collection_id) or not isinstance(data.get("name"), str):
            continue
        tags.append({"id": collection_id, "name": data["name"][:200], "client": str(data.get("client") or "")[:200], "deleted_at": _parse_time(data.get("deletedAt")), "created_at": _parse_time(data.get("createdAt"))})
    return tags


def _files(tenant_id: uuid.UUID) -> dict[uuid.UUID, FoundDocument]:
    found: dict[uuid.UUID, FoundDocument] = {}
    prefix = f"{tenant_folder.kb_folder(tenant_id)}/{tenant_folder.FILES}/"
    for key, size in s3_storage.list_kb_objects(prefix, tenant_id=tenant_id):
        if key.endswith("/"):
            continue  # the empty folder marker
        match = _FILE_KEY.match(key[len(prefix):])
        if match:
            document_id = uuid.UUID(match.group("id"))
            found[document_id] = FoundDocument(id=document_id, filename=match.group("name"), size_bytes=size, key=key)
    return found


def _document_ids_in(namespace: uuid.UUID, tenant_id: uuid.UUID) -> set[uuid.UUID]:
    """The documents whose records sit in this collection's namespace (a record id is `<document id>#<n>`)."""
    ids: set[uuid.UUID] = set()
    for record_id in vector_store.list_ids(str(namespace), tenant_id):
        try:
            ids.add(uuid.UUID(record_id.split("#", 1)[0]))
        except ValueError:
            continue
    return ids


def scan(db: Session, tenant_id: uuid.UUID) -> Scan:
    """What the company's own accounts hold that the app does not show yet. READ ONLY toward the company's accounts. Raises what S3 or
    Pinecone raise; the caller decides how to say it."""
    tags = _read_tags(tenant_id)
    files = _files(tenant_id)
    have_collections = {row for row in db.scalars(select(KnowledgeBase.id)).all()}
    have_documents = {row for row in db.scalars(select(KnowledgeDocument.id)).all()}
    result = Scan()
    matched: set[uuid.UUID] = set()
    for tag in tags:
        in_namespace = _document_ids_in(tag["id"], tenant_id)
        documents = [files[d] for d in sorted(in_namespace, key=str) if d in files]
        matched.update(d.id for d in documents)
        missing = [d for d in documents if d.id not in have_documents]
        if tag["id"] in have_collections and not missing:
            continue  # already complete in the app
        result.collections.append(
            FoundCollection(id=tag["id"], name=tag["name"], client=tag["client"], deleted_at=tag["deleted_at"], created_at=tag["created_at"], documents=missing)
        )
    result.unmatched_files = len([d for d in files if d not in matched and d not in have_documents])
    return result


def restore(db: Session, ctx: Context) -> dict:
    """Writes our rows for what scan() found. Safe to run twice (what is already in the app is skipped). Commits. Returns the counts."""
    found = scan(db, ctx.tenant_id)
    have_collections = {row for row in db.scalars(select(KnowledgeBase.id)).all()}
    made_collections = made_documents = 0
    for item in found.collections:
        if item.id not in have_collections:
            collection = stamp_new(ctx, KnowledgeBase(id=item.id, name=item.name, client=item.client or "Restored", deleted_at=item.deleted_at))
            db.add(collection)
            db.flush()
            made_collections += 1
        for doc in item.documents:
            document = stamp_new(
                ctx,
                KnowledgeDocument(id=doc.id, collection_id=item.id, filename=doc.filename, size_bytes=doc.size_bytes, storage_url=doc.key, status="indexed"),
            )
            db.add(document)
            made_documents += 1
        if item.documents:
            db.flush()
            kb_cache.bump(db, item.id)  # search cache: documents were added to this collection
    counts = {"collections": made_collections, "documents": made_documents}
    audit.record(db, "storage.restored", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="company", entity_id=ctx.tenant_id, details=counts)
    db.commit()
    return counts
