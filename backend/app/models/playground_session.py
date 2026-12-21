import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin


class PlaygroundSession(TenantMixin, Base):
    """One row per Agent Studio "Test Agent" text-chat conversation — persists what used to be
    frontend-only state (test-agent-modal.tsx's `messages`) so a playground conversation survives
    closing the modal, and so a later Evaluator feature has something real to evaluate. `messages`
    mirrors Call.transcript's own shape/convention: a flat JSON list of {role, content}, not a
    normalized child table — every chat-turn-list column in this schema already follows that
    pattern (Call.transcript, Call.session_events), so this does too."""

    __tablename__ = "playground_sessions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    # NULL once the agent is deleted for good from the Recycle bin: the chat stays, shown as "Deleted agent" (migration f6a2c8d0b479).
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True
    )
    messages: Mapped[list] = mapped_column(JSON, nullable=False, server_default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
