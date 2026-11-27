import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, declared_attr, mapped_column

from app.database import Base

# The one tenant that exists today. Every row that predates multi-tenancy belongs to it. The id is fixed (not
# generated at migration time) so the migration, the database defaults and the code all agree on it, and so a
# restored copy of the database behaves exactly like the original.
DEFAULT_TENANT_ID = uuid.UUID("5b27a0e0-f2bb-4843-b2a1-a66364e9f153")
DEFAULT_TENANT_NAME = "Intime IT Services"
DEFAULT_TENANT_SLUG = "intime-it-services"

TENANT_STATUS_ONBOARDING = "onboarding"
TENANT_STATUS_ACTIVE = "active"
TENANT_STATUS_SUSPENDED = "suspended"
TENANT_STATUSES = (TENANT_STATUS_ONBOARDING, TENANT_STATUS_ACTIVE, TENANT_STATUS_SUSPENDED)

# There is NO database default on any tenant_id column (migration d4b8e1f6a307 dropped them): a row that does not say which
# company it belongs to is refused, never silently filed under the default tenant.


class Tenant(Base):
    """One company using the platform. Users and all business data belong to exactly one tenant."""

    __tablename__ = "tenants"
    __table_args__ = (
        CheckConstraint("status in ('onboarding', 'active', 'suspended')", name="ck_tenants_status"),
        # One company per GSTIN. Many companies may leave it empty (NULL), so the rule only covers rows that have one.
        Index("uq_tenants_gstin", "gstin", unique=True, postgresql_where=text("gstin is not null"), sqlite_where=text("gstin is not null")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    # Lower-case, URL-safe handle. This is what the Tenant field on the login form is matched against.
    slug: Mapped[str] = mapped_column(String, nullable=False, unique=True, index=True)
    status: Mapped[str] = mapped_column(String, nullable=False, server_default=TENANT_STATUS_ACTIVE)
    # The company's GST number, given (optionally) at sign-up: 15 characters, upper-case, format-checked only (no lookup).
    # Unique when present (see uq_tenants_gstin).
    gstin: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CreatedByMixin:
    """Who created the record. Used for "a User also sees what they created". NULL for rows that predate this column
    and have no known creator, or whose creator was deleted (the record is kept)."""

    @declared_attr
    def created_by_user_id(cls) -> Mapped[uuid.UUID | None]:
        return mapped_column(
            UUID(as_uuid=True),
            ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
            index=True,
        )


class TenantMixin:
    """Adds the required `tenant_id` foreign key. Deleting a tenant that still has data is refused (RESTRICT)."""

    @declared_attr
    def tenant_id(cls) -> Mapped[uuid.UUID]:
        return mapped_column(
            UUID(as_uuid=True),
            ForeignKey("tenants.id", ondelete="RESTRICT"),
            nullable=False,
            index=True,
        )
