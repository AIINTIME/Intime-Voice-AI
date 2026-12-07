import uuid
from datetime import datetime
from typing import Literal

from app.schemas.base import CamelModel


class CollectionCreate(CamelModel):
    name: str
    client: str = ""  # optional: only the name is required


class DocumentOut(CamelModel):
    id: uuid.UUID
    collection_id: uuid.UUID
    filename: str
    size_kb: int
    indexed_status: Literal["indexed", "indexing", "failed"]
    updated_at: datetime


class CollectionOut(CamelModel):
    id: uuid.UUID
    name: str
    client: str
    document_count: int
    embedding_status: Literal["synced", "syncing"]
    last_synced_at: datetime
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None = None  # set only in the recycle bin listing


class CollectionListResponse(CamelModel):
    collections: list[CollectionOut]


class CollectionDetailOut(CollectionOut):
    documents: list[DocumentOut] = []


class RetrievalRequest(CamelModel):
    query: str
    top_k: int = 5


class RetrievedChunkOut(CamelModel):
    # Pinecone record ids aren't necessarily UUIDs (e.g. manually-ingested records can have
    # human-readable ids like "HIDSAR_MDS_Fee_Entrance_2026-27 (1) 1-2") — see
    # app/services/vector_store.py.
    id: str
    text: str
    source: str
    score: float


class RetrievalResponse(CamelModel):
    results: list[RetrievedChunkOut]
