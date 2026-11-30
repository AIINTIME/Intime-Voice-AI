import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin


class DoNotCallNumber(TenantMixin, Base):
    """A phone number this tenant must never call (see app/services/dial_gateway.py).

    Deliberately separate from `contacts.dnd_status`: it is keyed by the phone number, not by a contact, so it
    still protects a person whose contact was deleted (an erasure request) and a person who was never saved as a
    contact. A row is never really deleted: removing a number sets removed_at, who removed it and why, so there is
    always a history. Only the number is kept, no name, to hold as little personal data as possible."""

    __tablename__ = "do_not_call_numbers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "phone_digits", name="uq_do_not_call_tenant_phone"),
        Index("ix_do_not_call_tenant_tail", "tenant_id", "phone_tail10"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    # The number as digits only, country code included when known: "919876543210".
    phone_digits: Mapped[str] = mapped_column(String, nullable=False)
    # The last 10 digits (or all digits when shorter). "+91 98765 43210" and "98765 43210" are the same person, so the
    # lookup compares this column. A rare look-alike across countries is blocked too: for do-not-call, over-blocking
    # is the safe side.
    phone_tail10: Mapped[str] = mapped_column(String, nullable=False)
    # "contact_flagged" | "requested" | "imported" | "manual"
    reason: Mapped[str] = mapped_column(String, nullable=False, server_default="manual")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    added_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    removed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    removal_reason: Mapped[str | None] = mapped_column(String, nullable=True)
