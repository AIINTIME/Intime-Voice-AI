import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.tenant import TenantMixin


class ScheduledCall(TenantMixin, Base):
    __tablename__ = "scheduled_calls"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    # Nullable since 2026-10-13 — a Bulk Call from CSV row that can't dial immediately (no free
    # slot) is queued the same way a Contact-based one is, but has no real Contact to point at.
    contact_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    # The logged-in person who scheduled (or bulk-queued) this call. Copied to calls.placed_by_user_id when the scheduler places it.
    # Empty for rows from before this column and for API-key calls.
    scheduled_by_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    phone: Mapped[str] = mapped_column(String, nullable=False)
    caller_name: Mapped[str | None] = mapped_column(String, nullable=True)
    caller_phone: Mapped[str | None] = mapped_column(String, nullable=True)
    # {"email": ..., "custom": {...}} for rows with no Contact (Bulk Call from CSV); copied to Call.ad_hoc_context
    context: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    # pending | placed | failed | cancelled
    status: Mapped[str] = mapped_column(String, server_default="pending", nullable=False, index=True)
    call_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("calls.id"), nullable=True)
    error: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    contact: Mapped["Contact | None"] = relationship()  # noqa: F821
    agent: Mapped["Agent | None"] = relationship()  # noqa: F821
    call: Mapped["Call | None"] = relationship()  # noqa: F821
