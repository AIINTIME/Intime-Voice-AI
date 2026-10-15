import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.providers.errors import ProviderNotConfigured
from app.schemas.knowledge import (
    CollectionCreate,
    CollectionDetailOut,
    CollectionListResponse,
    CollectionOut,
    DocumentOut,
    RetrievalRequest,
    RetrievalResponse,
    RetrievedChunkOut,
)
from app.services import storage, vector_store
from app.services.chunking import chunk_text
from app.services.kb_retrieval import search_collection
from app.services.text_extraction import UnsupportedFileType, extract_pages

logger = logging.getLogger("knowledge")

router = APIRouter(prefix="/api/kb", tags=["knowledge-base"])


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
def list_collections(client: str | None = None, db: Session = Depends(get_db)):
    stmt = select(KnowledgeBase)
    if client:
        stmt = stmt.where(KnowledgeBase.client == client)
    collections = db.scalars(stmt.order_by(KnowledgeBase.updated_at.desc())).all()
    return CollectionListResponse(collections=[_to_collection_out(db, c) for c in collections])


@router.post("/collections", response_model=CollectionOut, status_code=201)
def create_collection(payload: CollectionCreate, db: Session = Depends(get_db)):
    collection = KnowledgeBase(name=payload.name, client=payload.client)
    db.add(collection)
    db.commit()
    db.refresh(collection)
    return _to_collection_out(db, collection)


@router.get("/collections/{collection_id}", response_model=CollectionDetailOut)
def get_collection(collection_id: uuid.UUID, db: Session = Depends(get_db)):
    collection = db.get(KnowledgeBase, collection_id)
    if not collection:
        raise HTTPException(status_code=404, detail="Collection not found")

    docs = db.scalars(
        select(KnowledgeDocument)
        .where(KnowledgeDocument.collection_id == collection_id)
        .order_by(KnowledgeDocument.updated_at.desc())
    ).all()

    base = _to_collection_out(db, collection)
    return CollectionDetailOut(**base.model_dump(), documents=[_to_document_out(d) for d in docs])


@router.delete("/collections/{collection_id}", status_code=204)
def delete_collection(collection_id: uuid.UUID, db: Session = Depends(get_db)):
    collection = db.get(KnowledgeBase, collection_id)
    if not collection:
        raise HTTPException(status_code=404, detail="Collection not found")

    docs = db.scalars(select(KnowledgeDocument).where(KnowledgeDocument.collection_id == collection_id)).all()
    if docs:
        # Each collection has its own Pinecone namespace (str(collection_id)) — delete each
        # document's own id prefix within that namespace, never the whole namespace in one call,
        # so a partial failure can't wipe more than the specific document it failed on.
        for doc in docs:
            try:
                vector_store.delete_by_prefix(_chunk_id_prefix(doc.id), namespace=str(collection_id))
            except Exception:
                logger.exception(
                    "Pinecone delete failed for document %s in collection %s — Postgres rows still removed",
                    doc.id,
                    collection_id,
                )
            storage.delete_kb_document(doc.storage_url)
        db.query(KnowledgeDocument).filter(KnowledgeDocument.id.in_([d.id for d in docs])).delete(synchronize_session=False)
    db.delete(collection)
    db.commit()
    return None


@router.post("/collections/{collection_id}/documents", response_model=DocumentOut, status_code=201)
async def upload_document(collection_id: uuid.UUID, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Real upload → extract → chunk → embed pipeline (synchronous — Phase 1 has no background
    job queue, so this request blocks until indexing finishes or fails)."""
    collection = db.get(KnowledgeBase, collection_id)
    if not collection:
        raise HTTPException(status_code=404, detail="Collection not found")

    data = await file.read()
    filename = file.filename or "upload"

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
        document.storage_url = storage.save_kb_document(document.id, filename, data)
        pages = extract_pages(filename, file.content_type or "", data)

        chunk_records: list[tuple[str, int | None]] = []
        for page_index, page_text in enumerate(pages):
            for chunk in chunk_text(page_text):
                chunk_records.append((chunk, page_index + 1 if len(pages) > 1 else None))

        if chunk_records:
            # Text + vector live in Pinecone (server-side embedding, see vector_store.py) and
            # nothing about a chunk is mirrored into Postgres. Ids are derived from the owning
            # document rather than random, so a document's chunks can be found again (and deleted)
            # by id prefix alone — that is what replaces the old knowledge_chunks ledger table.
            # `page` rides along as metadata since there is no longer a row to hold it.
            pinecone_records = []
            for chunk_index, (content, page) in enumerate(chunk_records):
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
            vector_store.upsert(pinecone_records, namespace=str(collection_id))

        document.status = "indexed"
        db.commit()
    except (UnsupportedFileType, ProviderNotConfigured):
        document.status = "failed"
        db.commit()
        raise
    except Exception:
        document.status = "failed"
        db.commit()
        raise

    db.refresh(document)
    return _to_document_out(document)


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(document_id: uuid.UUID, db: Session = Depends(get_db)):
    document = db.get(KnowledgeDocument, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")

    try:
        vector_store.delete_by_prefix(_chunk_id_prefix(document_id), namespace=str(document.collection_id))
    except Exception:
        logger.exception("Pinecone delete failed for document %s — Postgres rows still removed", document_id)
    storage.delete_kb_document(document.storage_url)
    db.delete(document)
    db.commit()
    return None


@router.post("/collections/{collection_id}/retrieve", response_model=RetrievalResponse)
def retrieve(collection_id: uuid.UUID, payload: RetrievalRequest, db: Session = Depends(get_db)):
    """Real vector similarity search — replaces the old mockRetrieval() which returned the
    same 4 hardcoded chunks regardless of query."""
    collection = db.get(KnowledgeBase, collection_id)
    if not collection:
        raise HTTPException(status_code=404, detail="Collection not found")

    results = search_collection(db, collection_id, payload.query, top_k=payload.top_k)
    return RetrievalResponse(results=[RetrievedChunkOut(**r) for r in results])
