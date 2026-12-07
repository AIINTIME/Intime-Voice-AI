import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin

LEAD_STAGES = ("new", "contacted", "interested", "follow_up", "won", "lost")
OPEN_STAGES = ("new", "contacted", "interested", "follow_up")  # a lead in one of these can still be followed up


class Lead(TenantMixin, Base):
    """One person this organisation has spoken to on a campaign call, across all campaigns (the CRM card).

    Created and kept up to date by app/services/leads.py whenever a call is scored hot, warm or cold. The AI score never
    overwrites a person's choice: a manual temperature stays, and a stage moves by itself only from new or contacted."""

    __tablename__ = "leads"
    __table_args__ = (
        UniqueConstraint("tenant_id", "phone_digits", name="uq_leads_tenant_phone"),
        Index("ix_leads_tenant_temperature", "tenant_id", "temperature"),
        Index("ix_leads_tenant_stage", "tenant_id", "stage"),
        Index("ix_leads_tenant_follow_up", "tenant_id", "next_follow_up_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    phone_digits: Mapped[str] = mapped_column(String, nullable=False)  # "919876543210": how one person is recognised
    phone: Mapped[str] = mapped_column(String, nullable=False)  # "+919876543210": how it is shown
    name: Mapped[str] = mapped_column(String, nullable=False, server_default="")
    email: Mapped[str | None] = mapped_column(String, nullable=True)
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True
    )
    temperature: Mapped[str | None] = mapped_column(String, nullable=True)  # hot | warm | cold
    temperature_source: Mapped[str | None] = mapped_column(String, nullable=True)  # ai | manual
    temperature_reason: Mapped[str | None] = mapped_column(String, nullable=True)
    stage: Mapped[str] = mapped_column(String, nullable=False, server_default="new")
    lost_reason: Mapped[str | None] = mapped_column(String, nullable=True)
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    next_follow_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    follow_up_attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    last_call_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    last_campaign_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True
    )
    last_contacted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    converted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class LeadActivity(TenantMixin, Base):
    """The timeline and audit trail of one lead: notes, stage and temperature changes, owner changes, follow-ups.
    `actor_user_id` is empty when the system (the AI scoring or the automatic follow-up) did it."""

    __tablename__ = "lead_activities"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    lead_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # note | temperature | stage | owner | follow_up | call
    kind: Mapped[str] = mapped_column(String, nullable=False)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    body: Mapped[str | None] = mapped_column(Text, nullable=True)  # the note text
    detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # {"from": ..., "to": ...} and similar
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
