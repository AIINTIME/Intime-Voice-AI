"""What happens to a company's Knowledge Base when it changes where its files are stored (Settings > Database Setup).

  Hi & Hello Managed Services -> own accounts   wipe_platform_data: the company's collections, documents, agent links, search vectors
                                                 and stored files are deleted from OUR AWS S3 and OUR Pinecone, for good (DPDP: no
                                                 footprint of the company's information is left with us). Selective by company.
  own accounts -> Hi & Hello Managed Services   clear_records: only our database rows that describe data in the company's own
                                                 accounts are removed. Nothing is sent to the company's AWS or Pinecone.

The caller (app/routers/organization_storage.py) runs the wipe only after the company's own accounts passed the connection test and
after the Admin confirmed, and saves the switch only after the wipe finished. Caller commits the clear; the wipe commits one
collection at a time, so a row is gone only when its search vectors and files are gone."""

import logging
import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument
from app.models.user import User
from app.services import audit, s3_storage, storage, tenant_folder, vector_store

logger = logging.getLogger("storage_switch")


class StorageWipeFailed(Exception):
    """A search vector or a stored file of this company could not be deleted. The switch is NOT made. The caller shows the message."""


@dataclass(frozen=True)
class KbCounts:
    collections: int  # every collection of the company: active, in the recycle bin, and purged but kept by the retention box
    documents: int
    agent_links: int

    def as_dict(self) -> dict:
        return {"collections": self.collections, "documents": self.documents, "agentLinks": self.agent_links}


def count_kb(db: Session, tenant_id: uuid.UUID) -> KbCounts:
    def _count(model) -> int:
        return int(db.scalar(select(func.count()).select_from(model).where(model.tenant_id == tenant_id)) or 0)

    return KbCounts(_count(KnowledgeBase), _count(KnowledgeDocument), _count(AgentKnowledgeBase))


def _own_rows(db: Session, tenant_id: uuid.UUID, collection: KnowledgeBase):
    documents = db.scalars(select(KnowledgeDocument).where(KnowledgeDocument.collection_id == collection.id, KnowledgeDocument.tenant_id == tenant_id)).all()
    links = db.scalars(select(AgentKnowledgeBase).where(AgentKnowledgeBase.collection_id == collection.id, AgentKnowledgeBase.tenant_id == tenant_id)).all()
    return documents, links


def clear_records(db: Session, tenant_id: uuid.UUID) -> KbCounts:
    """Own accounts -> Managed. Deletes only our rows. Makes no call to the company's AWS or Pinecone. Caller commits."""
    counts = count_kb(db, tenant_id)
    for collection in db.scalars(select(KnowledgeBase).where(KnowledgeBase.tenant_id == tenant_id)).all():
        documents, links = _own_rows(db, tenant_id, collection)
        for row in (*links, *documents):
            db.delete(row)
        db.flush()
        db.delete(collection)
    db.flush()
    return counts


def sweep_platform_folder(db: Session, tenant_id: uuid.UUID) -> int:
    """Leaving the platform storage: deletes whatever is left under the company's `tenant_<last 6>/` folder in OUR bucket (files whose
    row is already gone, the folder markers). Skipped when our S3 is not configured (local disk) and, with an error in the log, when another
    company shares the folder name (the sweep would delete that company's files). Raises StorageWipeFailed when S3 refuses."""
    if not s3_storage.is_configured():
        return 0
    if tenant_folder.clashes(db, tenant_id):
        logger.error("STORAGE_SWEEP_SKIPPED_CLASH tenant=%s folder=%s", tenant_id, tenant_folder.folder_name(tenant_id))
        return 0
    try:
        return s3_storage.delete_tenant_folder(tenant_id)
    except Exception as exc:
        logger.exception("STORAGE_SWEEP_FAILED tenant=%s", tenant_id)
        raise StorageWipeFailed("The company's storage folder could not be emptied. Nothing was switched. Try again.") from exc


def wipe_platform_data(db: Session, tenant_id: uuid.UUID, actor: User | None = None) -> KbCounts:
    """Managed -> own accounts. Deletes this company's Knowledge Base from OUR S3 and OUR Pinecone, then its rows. Only this company:
    every query names the tenant, and the Pinecone call names one collection's namespace, never the index.

    Per collection: (1) the whole namespace of the collection in Pinecone, (2) every stored file, (3) the rows. A failure in (1) or (2)
    raises StorageWipeFailed and leaves that collection's rows in place, so the Admin can try again; collections already wiped stay
    wiped and each has its audit row (storage.kb_wiped). Commits one collection at a time."""
    total = count_kb(db, tenant_id)
    collections = db.scalars(select(KnowledgeBase).where(KnowledgeBase.tenant_id == tenant_id)).all()
    for collection in collections:
        collection_id = collection.id
        documents, links = _own_rows(db, tenant_id, collection)
        try:
            vector_store.delete_namespace(str(collection_id), tenant_id=tenant_id)
        except Exception as exc:
            logger.exception("STORAGE_WIPE_VECTORS_FAILED collection=%s", collection_id)
            raise StorageWipeFailed("The search service could not delete this company's data. Nothing was switched. Try again.") from exc
        for document in documents:
            try:
                storage.delete_kb_document(document.storage_url, tenant_id=tenant_id, strict=True)
            except Exception as exc:
                logger.exception("STORAGE_WIPE_FILE_FAILED document=%s", document.id)
                raise StorageWipeFailed("A stored file could not be deleted. Nothing was switched. Try again.") from exc
        for row in (*links, *documents):
            db.delete(row)
        db.flush()
        db.delete(collection)
        audit.record(
            db, "storage.kb_wiped", user=actor, tenant_id=tenant_id, entity_type="knowledge_base", entity_id=collection_id,
            details={"documents": len(documents), "agentLinks": len(links)},
        )
        db.commit()
    sweep_platform_folder(db, tenant_id)
    return total
