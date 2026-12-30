import asyncio
import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.kbcache import admin as kb_cache
from app.models.catalogue import ACTION_DELETE_COLLECTION, ACTION_DELETE_DOCUMENTS, ACTION_NEW_COLLECTION, ACTION_UPLOAD_DOCUMENTS
from app.models.knowledge import KnowledgeBase, KnowledgeDocument, StructuredKnowledgeRecord
from app.providers.errors import ProviderNotConfigured
from app.schemas.knowledge import (
    CollectionCreate,
    CollectionDetailOut,
    CollectionListResponse,
    CollectionOut,
    DocumentOut,
    KbLimitsOut,
    RetrievalRequest,
    RetrievalResponse,
    RetrievedChunkOut,
)
from app.schemas.tenant_storage import StorageStatusOut
from app.services import audit, kb_limits, kb_restore, recycle_bin, retention, storage, storage_choice, structured_ingestion, structured_retrieval, tenant_folder, tenant_storage, vector_store
from app.services.chunking import chunk_text
from app.services.kb_retrieval import search_collection
from app.services.tenancy import Context, get_context, get_scoped, require_access, require_item, scope, stamp_new
from app.services.tenant_storage import TenantStorageError
from app.services.text_extraction import UnreadableFile, UnsupportedFileType, extract_pages

logger = logging.getLogger("knowledge")

# Agent Studio page. Every route needs a login and the page; collections and their documents are this tenant's, and a
# User only gets the collections assigned to or created by them (documents follow their collection).
router = APIRouter(prefix="/api/kb", tags=["knowledge-base"], dependencies=[Depends(require_access(read=("agent_studio.knowledge_base", "agent_studio.agents"), write=("agent_studio.knowledge_base",)))])


def _store_error(action: str, exc: Exception) -> HTTPException:
    """A readable error for a Pinecone / vector-store failure, instead of a bare 500 with no reason."""
    if isinstance(exc, TenantStorageError):
        return HTTPException(status_code=409, detail=str(exc))
    if isinstance(exc, ProviderNotConfigured):
        return HTTPException(status_code=503, detail="The knowledge base search service (Pinecone) is not configured on the server.")
    reason = " ".join(str(exc).split())[:200] or type(exc).__name__
    return HTTPException(status_code=502, detail=f"The knowledge base search service rejected the {action}: {reason}")


def _chunk_id_prefix(document_id: uuid.UUID) -> str:
    """Every Pinecone chunk id for a document starts with this. Deriving ids from the document is
    what lets a document's chunks be deleted without a Postgres ledger of them — so upload and
    delete MUST build the id the same way, hence the single helper. `#` is Pinecone's documented
    prefix separator."""
    return f"{document_id}#"


def _collection_stats(db: Session, collection: KnowledgeBase) -> tuple[int, str, datetime]:
    docs = db.scalars(select(KnowledgeDocument).where(KnowledgeDocument.collection_id == collection.id)).all()
    document_count = len(docs)
    embedding_status = "syncing" if any(d.status == "indexing" for d in docs) else "synced"
    last_synced_at = max((d.updated_at for d in docs), default=collection.updated_at)
    return document_count, embedding_status, last_synced_at


def _to_collection_out(db: Session, collection: KnowledgeBase) -> CollectionOut:
    document_count, embedding_status, last_synced_at = _collection_stats(db, collection)
    return CollectionOut(
        id=collection.id,
        name=collection.name,
        client=collection.client,
        document_count=document_count,
        embedding_status=embedding_status,  # type: ignore[arg-type]
        last_synced_at=last_synced_at,
        created_at=collection.created_at,
        updated_at=collection.updated_at,
        deleted_at=collection.deleted_at,
    )


def _to_document_out(doc: KnowledgeDocument) -> DocumentOut:
    return DocumentOut(
        id=doc.id,
        collection_id=doc.collection_id,
        filename=doc.filename,
        size_kb=max(1, doc.size_bytes // 1024),
        indexed_status=doc.status,  # type: ignore[arg-type]
        updated_at=doc.updated_at,
    )


@router.get("/collections", response_model=CollectionListResponse)
def list_collections(
    client: str | None = None, trash: bool = False, db: Session = Depends(get_db), ctx: Context = Depends(get_context)
):
    """The working list (default): collections nobody has deleted. `trash=true`: the recycle bin —
    collections someone deleted but has not also deleted from the recycle bin (and so can still
    restore). Once it is also deleted from the recycle bin (`purged_at` set) it drops out of both."""
    stmt = scope(select(KnowledgeBase), KnowledgeBase, ctx).where(KnowledgeBase.purged_at.is_(None))
    stmt = stmt.where(KnowledgeBase.deleted_at.is_not(None) if trash else KnowledgeBase.deleted_at.is_(None))
    if client:
        stmt = stmt.where(KnowledgeBase.client == client)
    collections = db.scalars(stmt.order_by(KnowledgeBase.updated_at.desc())).all()
    return CollectionListResponse(collections=[_to_collection_out(db, c) for c in collections])


@router.post("/collections", response_model=CollectionOut, status_code=201, dependencies=[Depends(require_item(ACTION_NEW_COLLECTION))])
def create_collection(payload: CollectionCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    kb_limits.require_enabled(db, ctx.tenant_id)  # no permission to set up a Knowledge Base: no new collection
    collection = stamp_new(ctx, KnowledgeBase(name=payload.name, client=payload.client))
    db.add(collection)
    db.flush()
    audit.record(db, "knowledge.created", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="knowledge_base", entity_id=collection.id, details={"name": collection.name})
    db.commit()
    db.refresh(collection)
    kb_restore.write_tag(ctx.tenant_id, collection)  # own accounts only: the name is also kept in the company's own bucket
    return _to_collection_out(db, collection)


@router.get("/collections/{collection_id}", response_model=CollectionDetailOut)
def get_collection(collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found")

    docs = db.scalars(
        select(KnowledgeDocument)
        .where(KnowledgeDocument.collection_id == collection_id)
        .order_by(KnowledgeDocument.updated_at.desc())
    ).all()

    base = _to_collection_out(db, collection)
    return CollectionDetailOut(**base.model_dump(), documents=[_to_document_out(d) for d in docs])


@router.delete("/collections/{collection_id}", status_code=204, dependencies=[Depends(require_item(ACTION_DELETE_COLLECTION))])
def delete_collection(collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Moves the collection to the recycle bin (`deleted_at`) — not a real row delete. Its documents,
    agent attachments and Pinecone vectors are all left exactly as they are, so `restore_collection`
    below can bring it back whole. It drops out of `list_collections`' default list and out of a live
    call's retrieval (prompt_context.get_agent_kb_collection_ids) the moment this commits.

    Unless the company has turned the Knowledge Base recycle bin off (Settings > Recycle Bin): then this immediately
    follows with the same purge `purge_collection` does, in one request."""
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found")

    # Read before any mutation: on a missing-table rollback (see app/services/recycle_bin.py) there is nothing yet
    # in this transaction to lose.
    skip_bin = not recycle_bin.enabled(db, ctx.tenant_id, recycle_bin.KIND_KB)
    collection.deleted_at = datetime.now(timezone.utc)
    kb_cache.bump(db, collection.id)  # search cache: the collection left the live set
    audit.record(db, "knowledge.deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="knowledge_base", entity_id=collection.id, details={"name": collection.name, "to": "recycle_bin"})
    if skip_bin:
        collection_key = collection.id
        _purge_collection(db, ctx, collection)
        db.commit()
        kb_restore.remove_tag(ctx.tenant_id, collection_key)
        return None
    db.commit()
    kb_restore.write_tag(ctx.tenant_id, collection)
    return None


@router.post(
    "/collections/{collection_id}/restore",
    response_model=CollectionOut,
    dependencies=[Depends(require_item(ACTION_DELETE_COLLECTION))],
)
def restore_collection(collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Takes the collection back out of the recycle bin. Refused once it has also been deleted from
    the recycle bin (`purged_at` set) — at that point only a future Super Admin screen can bring it
    back, which is out of scope here."""
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is None or collection.purged_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found in the recycle bin")

    collection.deleted_at = None
    kb_cache.bump(db, collection.id)  # search cache: the collection is back
    audit.record(db, "knowledge.restored", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="knowledge_base", entity_id=collection.id, details={"name": collection.name})
    db.commit()
    db.refresh(collection)
    kb_restore.write_tag(ctx.tenant_id, collection)
    return _to_collection_out(db, collection)


def _purge_collection(db: Session, ctx: Context, collection: KnowledgeBase) -> None:
    """Shared by the recycle bin's own purge button and, when the company's Knowledge Base recycle bin is off, by
    delete_collection itself. Caller commits (and, on success, removes the kb_restore tag).

    What happens to the data follows the company's Knowledge base retention box (Settings > Personalization,
    app/services/retention.py), read at this moment. On: the row, its documents and its Pinecone vectors are kept (`purged_at`), so the
    Super Admin application can restore it. Off: all of it is deleted for real (row, documents, vectors, stored files)."""
    kept = retention.keep_after_purge(db, ctx.tenant_id, retention.KIND_KB)
    name, collection_key = collection.name, collection.id
    if kept:
        collection.purged_at = datetime.now(timezone.utc)
        kb_cache.bump(db, collection.id)  # search cache: kept for the Super Admin, but gone for the company
    else:
        try:
            retention.delete_knowledge_base_for_good(db, collection, ctx.tenant_id)
        except retention.RetentionDeleteFailed as exc:
            db.rollback()
            raise HTTPException(status_code=502, detail=str(exc)) from exc
    audit.record(db, "knowledge.purged", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="knowledge_base", entity_id=collection_key, details={"name": name, "keptForSuperAdmin": kept, "destroyed": not kept})


@router.delete(
    "/collections/{collection_id}/purge",
    status_code=204,
    dependencies=[Depends(require_item(ACTION_DELETE_COLLECTION))],
)
def purge_collection(collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Deletes the collection from the recycle bin — the second, final layer. From this tenant's own side it is simply gone: it cannot
    list it, restore it or see it again."""
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is None or collection.purged_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found in the recycle bin")

    collection_key = collection.id
    _purge_collection(db, ctx, collection)
    db.commit()
    kb_restore.remove_tag(ctx.tenant_id, collection_key)  # gone from the company's view: its name tag goes too (own accounts only)
    return None


STORAGE_NOT_CHOSEN = {
    "code": "storage_not_chosen",
    "message": "Choose where your files are stored first: open Settings > Database Setup and pick Hi & Hello Managed Services or your own AWS and Pinecone.",
}


@router.get("/limits", response_model=KbLimitsOut)
def knowledge_limits(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """What the platform allows this company (any person with this page may ask): whether a Knowledge Base may be set up, the largest
    file, the most documents in total and how many are used. `enforced` is false on a database that has no limits table yet."""
    limits = kb_limits.get_limits(db, ctx.tenant_id)
    return KbLimitsOut(
        enabled=limits.enabled,
        enforced=limits.enforced,
        max_file_size_mb=limits.max_file_mb,
        max_number_of_files=limits.max_files,
        files_used=kb_limits.count_files(db, ctx.tenant_id),
    )


@router.get("/storage-status", response_model=StorageStatusOut)
def storage_status(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Has the organisation chosen where its Knowledge Base files and search data live? Any person with this page may ask (the
    Admin-only Database Setup route holds the details). While not chosen, an upload is refused."""
    try:
        choice = storage_choice.get_choice(db, ctx.tenant_id)
    except storage_choice.StorageChoiceMissing as exc:
        raise HTTPException(status_code=503, detail="Choosing where files are stored is not available until the database update has been applied.") from exc
    return StorageStatusOut(chosen=choice.value is not None, mode=choice.value)  # type: ignore[arg-type]


@router.post("/collections/{collection_id}/documents", response_model=DocumentOut, status_code=201, dependencies=[Depends(require_item(ACTION_UPLOAD_DOCUMENTS))])
async def upload_document(collection_id: uuid.UUID, file: UploadFile = File(...), db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Synchronous upload and indexing. Text documents use extract → sentence-aware chunk;
    structured files use one record per logical row/object when the feature flag is on.
    Both paths send text to Pinecone for integrated embedding (see vector_store.py).

    A file that cannot be read (wrong type, damaged, scanned PDF, too big) is refused up front with a
    clear message and leaves no row behind. Storage or indexing failure leaves a "failed" row."""
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found")

    # The platform's permission and limits for this company (table sa_kb_details, app/services/kb_limits.py): switched on, then at most
    # `max_file_size_mb` per file and `max_number_of_files` documents in total across all its collections.
    limits = kb_limits.require_enabled(db, ctx.tenant_id)
    if limits.max_files is not None and kb_limits.count_files(db, ctx.tenant_id) >= limits.max_files:
        raise HTTPException(status_code=409, detail=kb_limits.file_limit_reached(limits))  # refused before the file is even read

    # No upload until the organisation has chosen where its files go. Read fresh from the database, and the cached storage settings of
    # this process are dropped, so a choice made a moment ago on another server process can never send this file to the wrong place.
    try:
        chosen = storage_choice.get_choice(db, ctx.tenant_id).value
    except storage_choice.StorageChoiceMissing as exc:
        raise HTTPException(status_code=503, detail="Choosing where files are stored is not available until the database update has been applied.") from exc
    if chosen is None:
        raise HTTPException(status_code=409, detail=STORAGE_NOT_CHOSEN)
    tenant_storage.invalidate(ctx.tenant_id)
    if chosen != "custom":
        # Our shared bucket: the company's folder is named by the last six characters of its id. If another company has the same six,
        # nothing is written (their files would share a folder, and deleting one company's folder would delete the other's).
        try:
            tenant_folder.assert_unique(db, ctx.tenant_id)
        except tenant_folder.TenantFolderClash as exc:
            raise HTTPException(status_code=503, detail="Your storage folder could not be created safely. Contact Hi & Hello support.") from exc

    max_bytes = limits.max_file_bytes
    data = await file.read(max_bytes + 1)  # one byte over the cap is enough to know it is too big
    if len(data) > max_bytes:
        raise HTTPException(status_code=413, detail=f"This file is larger than the {limits.max_file_mb} MB limit.")
    filename = file.filename or "upload"

    structured = bool(settings.kb_structured_enabled and structured_ingestion.is_structured(filename))
    try:
        # Parsing and document extraction are CPU-bound; keep them off the event loop.
        if structured:
            records = await asyncio.to_thread(structured_ingestion.parse_structured, filename, data)
        else:
            pages = await asyncio.to_thread(extract_pages, filename, file.content_type or "", data)
    except UnsupportedFileType as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    except UnreadableFile as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    # The count that counts: taken under a short per-company lock that lasts until this document's row is committed, so two uploads at the
    # same moment cannot both take the last place.
    if limits.max_files is not None:
        kb_limits.lock_company(db, ctx.tenant_id)
        if kb_limits.count_files(db, ctx.tenant_id) >= limits.max_files:
            db.rollback()
            raise HTTPException(status_code=409, detail=kb_limits.file_limit_reached(limits))
    document = KnowledgeDocument(
        collection_id=collection_id,
        filename=filename,
        size_bytes=len(data),
        storage_url="",
        status="indexing",
    )
    db.add(document)
    db.commit()
    db.refresh(document)

    try:
        document.storage_url = storage.save_kb_document(document.id, filename, data, tenant_id=ctx.tenant_id)
    except Exception as exc:
        if structured:
            logger.error("KB_STRUCTURED_UPLOAD_STORAGE_FAILED document=%s error_type=%s", document.id, type(exc).__name__)
        else:
            logger.exception("KB_UPLOAD_STORAGE_FAILED document=%s file=%s", document.id, filename)
        document.status = "failed"
        db.commit()
        reason = " ".join(str(exc).split())[:200] or type(exc).__name__
        raise HTTPException(status_code=502, detail=f"The file could not be saved to storage: {reason}") from exc

    saved_storage_url = document.storage_url
    try:
        chunk_records: list[tuple[str, int | None]] = []
        if not structured:
            for page_index, page_text in enumerate(pages):
                for chunk in chunk_text(page_text):
                    chunk_records.append((chunk, page_index + 1 if len(pages) > 1 else None))

        if chunk_records or structured:
            # Text + vector live in Pinecone (server-side embedding, see vector_store.py) and
            # nothing about a chunk is mirrored into Postgres. Ids are derived from the owning
            # document rather than random, so a document's chunks can be found again (and deleted)
            # by id prefix alone — that is what replaces the old knowledge_chunks ledger table.
            # `page` rides along as metadata since there is no longer a row to hold it.
            pinecone_records = []
            for chunk_index, (content, page) in enumerate(chunk_records if not structured else [(r.text, None) for r in records]):
                record = {
                    "_id": f"{_chunk_id_prefix(document.id)}{chunk_index}",
                    "text": content,
                    "source": filename,
                    "chunk_index": chunk_index,
                }
                if page is not None:
                    record["page"] = page
                pinecone_records.append(record)
            # Namespaced per collection so one client's documents are never visible to a search
            # scoped to a different collection (see vector_store.py's namespace support).
            await asyncio.to_thread(
                vector_store.upsert, pinecone_records, namespace=str(collection_id), tenant_id=ctx.tenant_id
            )

        if structured:
            # The database lookup is the exact source of truth. Only publish it after
            # every Pinecone batch succeeds; a partial upsert cannot become indexed.
            db.add_all([
                StructuredKnowledgeRecord(
                    id=f"{_chunk_id_prefix(document.id)}{i}", tenant_id=ctx.tenant_id,
                    document_id=document.id, collection_id=collection_id,
                    values=record.values, parent_values=record.parent, text=record.text,
                    source=filename, path=record.path, sheet=record.sheet, row_number=record.row_number,
                ) for i, record in enumerate(records)
            ])

        document.status = "indexed"
        kb_cache.bump(db, collection_id)  # search cache: this collection's content changed
        audit.record(
            db, "knowledge.document_uploaded", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="knowledge_document", entity_id=document.id,
            details={"fileName": filename, "knowledgeBaseId": collection_id},
        )
        db.commit()
    except Exception as exc:
        if structured:
            logger.error("KB_STRUCTURED_UPLOAD_FAILED document=%s collection=%s error_type=%s", document.id, collection_id, type(exc).__name__)
        else:
            logger.exception("KB_UPLOAD_FAILED document=%s collection=%s file=%s", document.id, collection_id, filename)
        if structured:
            db.rollback()
            try:
                await asyncio.to_thread(vector_store.delete_by_prefix, _chunk_id_prefix(document.id), namespace=str(collection_id), tenant_id=ctx.tenant_id)
            except Exception:
                logger.exception("KB_UPLOAD_PARTIAL_CLEANUP_FAILED document=%s", document.id)
            db.query(StructuredKnowledgeRecord).filter(StructuredKnowledgeRecord.document_id == document.id).delete()
            document = db.get(KnowledgeDocument, document.id)
            document.storage_url = saved_storage_url
        document.status = "failed"
        kb_cache.bump(db, collection_id)  # a half indexed upload may have written some chunks: never serve an older view
        db.commit()
        if structured:
            raise HTTPException(status_code=502, detail="Structured indexing failed. The file was marked failed; retry or delete it.") from exc
        raise _store_error("upload", exc) from exc

    db.refresh(document)
    return _to_document_out(document)


@router.delete("/documents/{document_id}", status_code=204, dependencies=[Depends(require_item(ACTION_DELETE_DOCUMENTS))])
def delete_document(document_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    document = get_scoped(db, KnowledgeDocument, document_id, ctx)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")

    try:
        vector_store.delete_by_prefix(
            _chunk_id_prefix(document_id), namespace=str(document.collection_id), tenant_id=ctx.tenant_id
        )
    except Exception:
        logger.exception("Pinecone delete failed for document %s — Postgres rows still removed", document_id)
    storage.delete_kb_document(document.storage_url, tenant_id=ctx.tenant_id)
    audit.record(
        db, "knowledge.document_deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="knowledge_document", entity_id=document_id,
        details={"fileName": document.filename, "knowledgeBaseId": document.collection_id},
    )
    kb_cache.bump(db, document.collection_id)  # search cache: this collection's content changed
    db.delete(document)
    db.commit()
    return None


@router.post("/collections/{collection_id}/retrieve", response_model=RetrievalResponse, response_model_exclude_none=True)
def retrieve(collection_id: uuid.UUID, payload: RetrievalRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Semantic search by default; optional exact or combined structured search."""
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found")

    mode = getattr(payload, "mode", "semantic")
    if mode != "semantic" and not settings.kb_structured_enabled:
        raise HTTPException(status_code=409, detail="Structured Knowledge Base retrieval is not enabled.")
    if mode == "semantic" and not payload.query.strip():
        return RetrievalResponse(results=[])
    if mode == "combined" and not payload.query.strip():
        raise HTTPException(status_code=422, detail="Combined retrieval requires a query.")
    try:
        if mode == "semantic":
            results = search_collection(db, collection_id, payload.query, top_k=payload.top_k, tenant_id=ctx.tenant_id)
        elif mode == "structured":
            results = structured_retrieval.exact(db, [collection_id], ctx.tenant_id, payload.filters, top_k=payload.top_k)
        else:
            results = structured_retrieval.combined(db, [collection_id], ctx.tenant_id, payload.filters, payload.query, top_k=payload.top_k)
    except structured_retrieval.InvalidFilter as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except structured_retrieval.CombinedUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("KB_RETRIEVE_FAILED collection=%s", collection_id)
        raise _store_error("search", exc) from exc
    return RetrievalResponse(results=[RetrievedChunkOut(**r) for r in results])


@router.get("/collections/{collection_id}/schema")
def collection_schema(collection_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    collection = get_scoped(db, KnowledgeBase, collection_id, ctx)
    if not collection or collection.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Collection not found")
    if not settings.kb_structured_enabled:
        raise HTTPException(status_code=409, detail="Structured Knowledge Base retrieval is not enabled.")
    return {"fields": structured_retrieval.schema(db, [collection_id], ctx.tenant_id)}
