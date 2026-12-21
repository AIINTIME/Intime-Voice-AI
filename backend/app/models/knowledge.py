import time
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String, func, text
from sqlalchemy.dialects.postgresql import UUID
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


class AgentKnowledgeBase(TenantMixin, Base):
    __tablename__ = "agent_knowledge_bases"

    agent_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id"), primary_key=True)
    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("knowledge_bases.id"), primary_key=True
    )
