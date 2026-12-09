import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin

STORAGE_MODE_MANAGED = "managed"
STORAGE_MODE_CUSTOM = "custom"

CONSENT_ACCEPTED = "accepted"
CONSENT_WITHDRAWN = "withdrawn"


class TenantStorageSettings(TenantMixin, Base):
    """Where this tenant's Knowledge Base files and search data live (Settings > Database Setup).

    No row, or mode "managed": the platform's own S3 bucket and Pinecone index (settings in app/config.py).
    Mode "custom": the tenant's own AWS S3 bucket and Pinecone index. The two secret keys and the AWS key id are
    stored encrypted in `secrets_enc` (app/services/secret_box.py) and are never returned by the API."""

    __tablename__ = "tenant_storage_settings"
    __table_args__ = (
        UniqueConstraint("tenant_id", name="uq_tenant_storage_settings_tenant"),
        CheckConstraint("mode in ('managed', 'custom')", name="ck_tenant_storage_settings_mode"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    mode: Mapped[str] = mapped_column(String, nullable=False, server_default=STORAGE_MODE_MANAGED)
    # Not secret: where the data goes.
    aws_region: Mapped[str | None] = mapped_column(String, nullable=True)
    s3_bucket: Mapped[str | None] = mapped_column(String, nullable=True)
    pinecone_host: Mapped[str | None] = mapped_column(String, nullable=True)
    pinecone_index_name: Mapped[str | None] = mapped_column(String, nullable=True)
    pinecone_namespace: Mapped[str | None] = mapped_column(String, nullable=True)
    # Fernet token of {"aws_access_key_id", "aws_secret_access_key", "pinecone_api_key"}.
    secrets_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TenantStorageConsent(TenantMixin, Base):
    """Append-only record that an Admin agreed (or withdrew) to keep this tenant's data on Hi & Hello managed
    infrastructure. One row per action; the newest row is the current state. Same approach as the `consents` table (formerly user_consents)."""

    __tablename__ = "tenant_storage_consents"
    __table_args__ = (
        CheckConstraint("action in ('accepted', 'withdrawn')", name="ck_tenant_storage_consents_action"),
        Index("ix_tenant_storage_consents_tenant_created", "tenant_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    email: Mapped[str] = mapped_column(String, nullable=False)  # snapshot: still known if the user is later deleted
    action: Mapped[str] = mapped_column(String, nullable=False)
    version: Mapped[str] = mapped_column(String, nullable=False)
    wording: Mapped[str] = mapped_column(Text, nullable=False)  # the exact text that was agreed to
    ip: Mapped[str | None] = mapped_column(String, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
