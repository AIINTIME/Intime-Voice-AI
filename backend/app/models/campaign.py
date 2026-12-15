import uuid
from datetime import datetime

from sqlalchemy import ARRAY, JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin

CAMPAIGN_STATUSES = ("draft", "scheduled", "running", "paused", "completed", "stopped")
CONTACT_STATUSES = ("pending", "dialing", "completed", "failed", "skipped")


class Campaign(TenantMixin, CreatedByMixin, Base):
    """An outbound campaign: one agent dialing a snapshot of contacts inside a calling window, with pacing and
    a retry policy. The engine in app/services/campaign_runner.py only ever dials `running` campaigns."""

    __tablename__ = "campaigns"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name: Mapped[str] = mapped_column(String, nullable=False)
    # NULL once the agent is deleted for good from the Recycle bin: the campaign and its calls stay, shown as "Deleted agent" (migration f6a2c8d0b479).
    agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="draft", index=True)

    # Audience = Contacts matching ALL of: this client (if set) and ANY of these tags (if set). Snapshotted into
    # campaign_contacts when the campaign is started, so later contact edits don't change a running campaign.
    client: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    audience_tags: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    # "contacts" = the audience is picked from saved Contacts by client/tags and snapshotted at start;
    # "csv" = people uploaded from a CSV and kept ONLY inside this campaign (never added to Contacts).
    audience_source: Mapped[str] = mapped_column(String, nullable=False, server_default="contacts")
    skip_dnd: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    require_consent: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")

    start_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    window_days: Mapped[list] = mapped_column(JSON, nullable=False)  # ["mon", ... "sun"] subset
    window_start: Mapped[str] = mapped_column(String, nullable=False, server_default="09:00")  # HH:MM local
    window_end: Mapped[str] = mapped_column(String, nullable=False, server_default="21:00")
    timezone: Mapped[str] = mapped_column(String, nullable=False, server_default="Asia/Kolkata")

    # Optional plain-language rules for what makes a lead hot / warm / cold in THIS campaign
    # (app/services/lead_scoring.py); empty -> the built-in default rubric.
    lead_rubric: Mapped[str | None] = mapped_column(Text, nullable=True)

    max_concurrency: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="2")  # total tries per contact
    retry_delay_minutes: Mapped[int] = mapped_column(Integer, nullable=False, server_default="60")

    # Automatic follow-up (app/services/leads.py). OFF by default: a person turns it on for a campaign, which is the
    # approval. A lead scored hot or warm is called again after `follow_up_delay_hours`, at most `max_follow_ups` times,
    # always through this campaign's calling window, the do-not-call checks and the dial gateway.
    auto_follow_up: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    follow_up_delay_hours: Mapped[int] = mapped_column(Integer, nullable=False, server_default="24")
    max_follow_ups: Mapped[int] = mapped_column(Integer, nullable=False, server_default="2")

    created_by: Mapped[str] = mapped_column(String, nullable=False, server_default="Admin")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # completed or stopped


class CampaignContact(TenantMixin, Base):
    """One contact's progress inside one campaign."""

    __tablename__ = "campaign_contacts"
    __table_args__ = (UniqueConstraint("campaign_id", "phone", name="uq_campaign_contacts_campaign_phone"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    campaign_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    contact_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True)
    phone: Mapped[str] = mapped_column(String, nullable=False)
    name: Mapped[str] = mapped_column(String, nullable=False, server_default="")
    email: Mapped[str | None] = mapped_column(String, nullable=True)  # only for CSV-sourced rows
    # Extra CSV columns (CSV-sourced rows only) -> {{context.<key>}}; see app/services/call_context.py
    custom_fields: Mapped[dict] = mapped_column(JSON, server_default=text("'{}'"), nullable=False, default=dict)
    tags: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)  # only for CSV-sourced rows
    status: Mapped[str] = mapped_column(String, nullable=False, server_default="pending", index=True)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_call_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    last_disposition: Mapped[str | None] = mapped_column(String, nullable=True)
    skip_reason: Mapped[str | None] = mapped_column(String, nullable=True)
