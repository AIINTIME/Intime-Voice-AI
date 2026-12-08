import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Identity, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class SupportTicket(TenantMixin, CreatedByMixin, Base):
    """A Customer Support ticket. `client` is the same free-text client name agents carry; people
    (`reported_by`, `assigned_to`) are plain names until the app has user login."""

    __tablename__ = "support_tickets"
    # Lets the child tables prove their tenant is the ticket's tenant (migration t3a9c1e5b742, shared with the Super Admin app).
    __table_args__ = (UniqueConstraint("id", "tenant_id", name="uq_support_tickets_id_tenant"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    number: Mapped[int] = mapped_column(Integer, Identity(start=1001), unique=True, nullable=False)  # human id: #1001
    subject: Mapped[str] = mapped_column(String, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    client: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    category: Mapped[str] = mapped_column(String, nullable=False, server_default="general")
    priority: Mapped[str] = mapped_column(String, nullable=False, server_default="medium")
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="open", index=True)
    reported_by: Mapped[str] = mapped_column(String, nullable=False, server_default="")
    assigned_to: Mapped[str | None] = mapped_column(String, nullable=True)
    related_call_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("calls.id", ondelete="SET NULL"), nullable=True)
    related_agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    created_by_type: Mapped[str] = mapped_column(String, nullable=False, server_default="staff")  # staff | client (client portal = phase 2)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Never hard delete a ticket: set this. Every list and lookup skips a ticket that has it (the Super Admin app does too).
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # When the last message that is not an internal note arrived. A database trigger sets it; the Super Admin app reads it.
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SupportTicketComment(TenantMixin, Base):
    __tablename__ = "support_ticket_comments"
    # The database also holds a composite foreign key (ticket_id, tenant_id) to support_tickets (migration t3a9c1e5b742). It is not
    # declared here because tenant_id may carry only one foreign key in the models (tests/test_tenant_schema.py).

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    ticket_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    author: Mapped[str] = mapped_column(String, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    is_internal_note: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    # 'tenant' = written in this app, 'support' = written by the Super Admin. Write 'tenant' on purpose.
    sender_type: Mapped[str] = mapped_column(String(16), nullable=False, server_default="tenant")
    author_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SupportTicketAttachment(TenantMixin, Base):
    """File on a ticket (or on one of its comments). `storage_key` is an S3 key or a local path."""

    __tablename__ = "support_ticket_attachments"
    # The database also holds a composite foreign key (ticket_id, tenant_id) to support_tickets (migration t3a9c1e5b742). It is not
    # declared here because tenant_id may carry only one foreign key in the models (tests/test_tenant_schema.py).

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    ticket_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    comment_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("support_ticket_comments.id", ondelete="CASCADE"), nullable=True)
    filename: Mapped[str] = mapped_column(String, nullable=False)
    content_type: Mapped[str] = mapped_column(String, nullable=False, server_default="application/octet-stream")
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    storage_key: Mapped[str] = mapped_column(String, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SupportTicketEvent(TenantMixin, Base):
    """History line for the Activity tab: who changed what, when."""

    __tablename__ = "support_ticket_events"
    # The database also holds a composite foreign key (ticket_id, tenant_id) to support_tickets (migration t3a9c1e5b742). It is not
    # declared here because tenant_id may carry only one foreign key in the models (tests/test_tenant_schema.py).

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    ticket_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    actor: Mapped[str] = mapped_column(String, nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False)  # created|status|priority|category|assignee|subject|description|comment|note|attachment
    from_value: Mapped[str | None] = mapped_column(String, nullable=True)
    to_value: Mapped[str | None] = mapped_column(String, nullable=True)
    actor_type: Mapped[str] = mapped_column(String(16), nullable=False, server_default="tenant")  # tenant | support
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
