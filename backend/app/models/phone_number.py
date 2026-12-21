import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class PhoneNumber(TenantMixin, CreatedByMixin, Base):
    """A real inbound-capable phone number and which agent answers calls to it — the Telephony
    page's "Phone Numbers" + "Agent Mapping" sections. `livekit_inbound_trunk_id`/
    `livekit_dispatch_rule_id` are the real LiveKit-side resources this number is registered as
    (see app/services/livekit_inbound.py) — created when the number is added/assigned, deleted
    when it's removed or unassigned, so this row and LiveKit's own state never drift apart."""

    __tablename__ = "phone_numbers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    number: Mapped[str] = mapped_column(String, nullable=False, unique=True, index=True)
    label: Mapped[str | None] = mapped_column(String, nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    # Soft-delete marker: the Telephony page's own Recycle bin. Set by app/routers/phone_numbers.py::delete_phone_number,
    # which also detaches the number from live routing (it stops taking calls right away, same as a soft-deleted
    # Agent dropping out of active lists). list_phone_numbers filters these out by default; "delete permanently" is a
    # real row delete (no history table references phone_numbers.id — confirmed: calls/call_usage/scheduled_calls
    # never record which number carried a call), so nothing needs "Deleted number" handling the way Agents/Contacts do.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Which carrier a *bought* number came from (number_providers key, e.g. "twilio"). Decides which
    # LiveKit outbound trunk dials out when an agent presents this number as Caller ID — see
    # app/services/livekit_inbound.py::resolve_outbound_trunk_id. NULL = added manually, which
    # keeps using the default trunk.
    provider: Mapped[str | None] = mapped_column(String, nullable=True)
    # The Super Admin's carrier row this number was bought from: sa_telephony_providers.id. The database enforces it as a
    # foreign key (ON DELETE SET NULL, migration p4d8f6b2a135), but it is a plain UUID here because this app has no model of
    # that table. `provider` above is the same row's provider_key, kept as text because routing reads it. NULL = added by hand.
    provider_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    # The carrier's own id for this number (Twilio sid, Telnyx number_order id, AVOXI reference_id). NULL for a number
    # added by hand, or bought from a carrier whose purchase call returns none (Vobiz).
    provider_ref: Mapped[str | None] = mapped_column(String, nullable=True)
    # When it was bought through "Buy Phone Numbers". NULL for a number added by hand.
    purchased_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # The price shown in the search result it was bought from, echoed back by the client at purchase time
    # (app/services/number_providers/*.py::search() populates it; not every carrier repeats it on the purchase call
    # itself). Informational only - never used to charge anyone.
    purchase_monthly_fee: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    purchase_currency: Mapped[str | None] = mapped_column(String(length=3), nullable=True)

    # Which agent(s) use this number, for what direction, now live entirely in
    # app/models/agent_routing_rule.py::AgentRoutingRule (a real many-to-many: one number can
    # have several outbound rules from different agents, plus at most one inbound rule). The four
    # columns below are this table's *retired* one-number-one-agent design — kept, unused, rather
    # than dropped via migration (same established pattern as every other retired field on this
    # schema; f19c8a3d7e42's migration backfills any real data here into AgentRoutingRule once).
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True
    )
    call_type: Mapped[str] = mapped_column(String, server_default="inbound", nullable=False)
    livekit_inbound_trunk_id: Mapped[str | None] = mapped_column(String, nullable=True)
    livekit_dispatch_rule_id: Mapped[str | None] = mapped_column(String, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
