import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class AgentRoutingRule(TenantMixin, CreatedByMixin, Base):
    """One real routing rule: "this agent handles [inbound|outbound] calls on this phone
    number." Replaces the earlier one-number-one-agent design on `PhoneNumber` (that table's own
    `agent_id`/`call_type`/`livekit_inbound_trunk_id`/`livekit_dispatch_rule_id` columns are kept,
    unused, rather than dropped — same established pattern as every other retired field on this
    schema). Many rules can reference the same phone number (e.g. several agents each using one
    number as their outbound Caller ID) or the same agent (e.g. one agent answering two different
    DID numbers) — this is a real many-to-many join, not a single FK.

    Exactly one *enabled* "inbound" rule may exist per phone number at a time (enforced in
    app/routers/agent_routing_rules.py, not at the DB level, since "enabled" is what actually
    matters) — a real technical constraint, not just data hygiene: a phone number's LiveKit
    dispatch rule can only auto-dispatch to one agent, so a second concurrent inbound rule for the
    same number would be ambiguous about which agent should answer. "outbound" rules have no such
    limit; multiple agents can share one number as their Caller ID.
    """

    __tablename__ = "agent_routing_rules"
    __table_args__ = (UniqueConstraint("agent_id", "phone_number_id", "direction", name="uq_agent_routing_rule"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    agent_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id"), nullable=False)
    phone_number_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("phone_numbers.id"), nullable=False
    )
    # "inbound": this agent answers calls to this number (a real LiveKit inbound trunk + dispatch
    # rule is provisioned, see app/services/livekit_inbound.py). "outbound": no LiveKit inbound
    # resources at all — this number is used as the agent's real Caller ID when it places an
    # outbound call (app/services/livekit_dispatch.py::place_call's `from_number`).
    direction: Mapped[str] = mapped_column(String, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)

    # Real LiveKit SIP resources this rule currently has — only ever set for direction="inbound".
    livekit_inbound_trunk_id: Mapped[str | None] = mapped_column(String, nullable=True)
    livekit_dispatch_rule_id: Mapped[str | None] = mapped_column(String, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
