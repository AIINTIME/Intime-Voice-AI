import time
import uuid
from datetime import datetime

from sqlalchemy import JSON, BigInteger, DateTime, ForeignKey, Index, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class KnowledgeBase(TenantMixin, CreatedByMixin, Base):
    __tablename__ = "knowledge_bases"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    client: Mapped[str] = mapped_column(String, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # Two-layer soft delete, for the recycle bin. `deleted_at`: the user deleted it from the Knowledge
    # Base page — it moves to the recycle bin, still fully usable again by `restore`. `purged_at`: the
    # user then deleted it from the recycle bin too — gone from their view. While the company's Knowledge
    # base retention is on (consents.kb_consent) the row, its documents and its Pinecone vectors are left
    # untouched so the Super Admin application can bring it back; with retention off the purge deletes
    # them all for good (app/services/retention.py).
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # "The content of this collection changed", for the Knowledge Base search cache (app/kbcache/). Starts from the clock in
    # milliseconds and only ever moves forward (app/kbcache/admin.py::bump), so a restored or recreated collection can never
    # repeat a revision an old cache entry was saved under.
    kb_revision: Mapped[int] = mapped_column(BigInteger, nullable=False, default=lambda: int(time.time() * 1000))

    documents: Mapped[list["KnowledgeDocument"]] = relationship(back_populates="collection")


class KnowledgeDocument(TenantMixin, Base):
    __tablename__ = "knowledge_documents"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("knowledge_bases.id"), nullable=False
    )
    filename: Mapped[str] = mapped_column(String, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    storage_url: Mapped[str] = mapped_column(String, nullable=False)
    status: Mapped[str] = mapped_column(String, server_default="indexing", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    collection: Mapped["KnowledgeBase"] = relationship(back_populates="documents")
    # No chunk relationship by design: chunks exist only in Pinecone, keyed by an id derived from
    # this document (see routers/knowledge.py::_chunk_id_prefix). The knowledge_chunks table that
    # used to mirror them was dropped once it no longer held content or embeddings.


class StructuredKnowledgeRecord(TenantMixin, Base):
    """Exact, typed counterpart of one structured Pinecone text record.

    The id uses the same document#ordinal prefix as ordinary chunks. Cascading
    from knowledge_documents covers every existing document/collection delete path.
    """

    __tablename__ = "kb_structured_records"
    __table_args__ = (
        Index("ix_kb_structured_tenant_collection", "tenant_id", "collection_id"),
        Index("ix_kb_structured_values_gin", "values", postgresql_using="gin", postgresql_ops={"values": "jsonb_path_ops"}),
    )

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("knowledge_documents.id", ondelete="CASCADE"), nullable=False, index=True)
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("knowledge_bases.id", ondelete="CASCADE"), nullable=False)
    values: Mapped[dict] = mapped_column(JSON().with_variant(JSONB, "postgresql"), nullable=False)
    parent_values: Mapped[dict | None] = mapped_column(JSON().with_variant(JSONB, "postgresql"), nullable=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String, nullable=False)
    path: Mapped[str] = mapped_column(String, nullable=False)
    sheet: Mapped[str | None] = mapped_column(String, nullable=True)
    row_number: Mapped[int | None] = mapped_column(Integer, nullable=True)


class AgentKnowledgeBase(TenantMixin, Base):
    __tablename__ = "agent_knowledge_bases"

    agent_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id"), primary_key=True)
    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("knowledge_bases.id"), primary_key=True
    )
