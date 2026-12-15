import uuid
from datetime import datetime

from sqlalchemy import ARRAY, JSON, Boolean, DateTime, ForeignKey, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class Contact(TenantMixin, CreatedByMixin, Base):
    __tablename__ = "contacts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    # Ciphertext when pii_encrypted is true (app/services/pii_crypto.py, per-tenant derived key),
    # plain text otherwise. Existing rows stay plain text forever unless they're later edited —
    # this column is never backfilled/rewritten in bulk. Real call sites read these through
    # app/services/contact_pii.py (plain_name/plain_phone/plain_email), never directly, so the
    # pii_encrypted check can't be forgotten.
    name: Mapped[str] = mapped_column(String, nullable=False)
    phone: Mapped[str] = mapped_column(String, nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String, nullable=True)
    pii_encrypted: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    source: Mapped[str | None] = mapped_column(String, nullable=True)
    # Free-form per-person values (whatsapp number, plan, ...) an agent prompt reads as {{context.<key>}} and Tools
    # send to n8n as callContext. Keys/values are validated by app/services/call_context.py::clean_custom_fields.
    custom_fields: Mapped[dict] = mapped_column(JSON, server_default=text("'{}'"), nullable=False, default=dict)
    tags: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    dnd_status: Mapped[str] = mapped_column(String, server_default="clear", nullable=False)
    consent_status: Mapped[str] = mapped_column(String, server_default="pending", nullable=False)
    consent_captured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # No longer required — contacts aren't scoped to a single client (see migration
    # c9f1a2b3d4e5, which drops the NOT NULL constraint this column used to have).
    client: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    calls: Mapped[list["Call"]] = relationship(back_populates="contact")  # noqa: F821
    audit_logs: Mapped[list["ContactAuditLog"]] = relationship(back_populates="contact")


class ContactAuditLog(TenantMixin, Base):
    __tablename__ = "contact_audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    # Nullable since the contact-purge migration (f3c6b8a1d947): a permanently-deleted contact's rows survive it with
    # this link empty, as the compliance trail for a contact that no longer exists. `reason` carries a name/phone
    # snapshot on the final "purged" row so the trail still reads sensibly once the contact is gone.
    contact_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String, nullable=False)
    reason: Mapped[str | None] = mapped_column(String, nullable=True)
    actor: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    contact: Mapped["Contact"] = relationship(back_populates="audit_logs")
