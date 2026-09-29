import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class PhoneNumber(Base):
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
    agent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agents.id"), nullable=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    # "inbound" (default): a real LiveKit inbound trunk/dispatch rule is provisioned so this
    # number rings into the assigned agent. "outbound": no inbound trunk is provisioned at all —
    # instead this number is used as the real Caller ID when the assigned agent places an
    # outbound call (see app/services/livekit_dispatch.py::place_call's sip_from_header use).
    # "both": both behaviors for the same number/agent pair.
    call_type: Mapped[str] = mapped_column(String, server_default="inbound", nullable=False)

    # Real LiveKit SIP resources this number is currently registered as — None until the number
    # has been assigned to an agent at least once (a number with no agent assigned has no real
    # LiveKit trunk/rule yet, since there's nothing to dispatch an inbound call to).
    livekit_inbound_trunk_id: Mapped[str | None] = mapped_column(String, nullable=True)
    livekit_dispatch_rule_id: Mapped[str | None] = mapped_column(String, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
