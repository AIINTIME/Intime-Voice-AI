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


class KbLimitsOut(CamelModel):
    """What the platform allows this company for its Knowledge Base (table sa_kb_details, read only)."""

    enabled: bool  # false: no permission to set up a Knowledge Base (no new collection, no upload)
    enforced: bool  # false: the limits table is not in this database, nothing is capped
    max_file_size_mb: int
    max_number_of_files: int | None = None  # None: no cap
    files_used: int


class CollectionDetailOut(CollectionOut):
    documents: list[DocumentOut] = []


class RetrievalRequest(CamelModel):
    query: str = ""
    top_k: int = 5
    mode: Literal["semantic", "structured", "combined"] = "semantic"
    filters: dict | None = None


class RetrievedChunkOut(CamelModel):
    # Pinecone record ids aren't necessarily UUIDs (e.g. manually-ingested records can have
    # human-readable ids like "HIDSAR_MDS_Fee_Entrance_2026-27 (1) 1-2") — see
    # app/services/vector_store.py.
    id: str
    text: str
    source: str
    score: float
    score_type: Literal["exact", "semantic"] | None = None
    fields: dict | None = None
    path: str | None = None
    sheet: str | None = None
    row_number: int | None = None
    parent: dict | None = None


class RetrievalResponse(CamelModel):
    results: list[RetrievedChunkOut]
