import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.catalogue import PAGE_KEYS  # noqa: F401  (the 15 sidebar pages; the full catalogue is in app/models/catalogue.py)

# The kinds of record an Admin can assign to a User. `resource_id` points at one of these tables, so it cannot be a real
# foreign key; the service layer checks that the record exists and belongs to the same tenant.
RESOURCE_TYPES = (
    "agent",
    "knowledge_base",
    "tool",
    "phone_number",
    "agent_routing_rule",
    "contact",
    "campaign",
    "evaluator",
    "regression_scenario",
    "integration",
    "support_ticket",
)


class Page(Base):
    """One row = one sidebar page of the application (Agent Studio, Call History ...). Shared by every tenant: there is no
    tenant_id, and only a migration changes these rows (app/models/catalogue.py is the code-side copy)."""

    __tablename__ = "pages"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    key: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    admin_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SubPage(Base):
    """One row = one tab or sub-page of a page (Tools inside Agent Studio). This is what an Admin grants access to. A page
    without tabs has one default sub-page. Shared by every tenant: no tenant_id, changed only by a migration."""

    __tablename__ = "sub_pages"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    page_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("pages.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    key: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    admin_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    # False for screens that are mock or local only: the permission then only shows or hides the screen.
    server_enforced: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TenantPageAccess(Base):
    """One row = the platform (the Super Admin application) switched this page on for this company, at view or edit. No row =
    the company does not have the page: nobody in it can open it, not even the Admin. Turning a page on turns on all of its
    sub-pages; the Admin then hands them out to Users (UserPageAccess). The level is a ceiling: a company on view can never
    give or use edit on that page.

    The table belongs to the Super Admin backend (migration 8d3b6f1a4c27, an `sa_` table). This application only READS it:
    it never inserts, updates or deletes a row."""

    __tablename__ = "sa_tenant_page_access"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    page_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("pages.id", ondelete="RESTRICT"), nullable=False)
    level: Mapped[str] = mapped_column(String, nullable=False, default="edit", server_default=text("'edit'"))
    granted_by: Mapped[str | None] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AccessItem(Base):
    """One row = a tab or a button under a sub-page (the third level: pages, sub_pages, then this). The platform (the Super Admin
    application) can set each one to View for a company. `key` is the stable name this application's code refers to, for example
    'agent_studio.agents.tab.voice_models'; app/models/catalogue.py::CAP_ITEMS says what each key guards. Shared by every tenant: no
    tenant_id. is_active = false means the platform retired the item.

    The table belongs to the Super Admin backend (migration y9f5b1d3e607, an `sa_` table). This application only READS it."""

    __tablename__ = "sa_access_items"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    key: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[str] = mapped_column(String, nullable=False)
    sub_page_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sub_pages.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TenantAccessCap(Base):
    """One row = the platform (the Super Admin application) lowered this sub-page, tab or button to View for this company. A
    row means View. No row means no cap (Edit, still limited by the levels above it). Exactly one of `sub_page_id` (a row of
    sub_pages, for example Agents) and `item_id` (a row of sa_access_items, for example the Voice & Models tab) is set.

    The table belongs to the Super Admin backend (migration y9f5b1d3e607, an `sa_` table). This application only READS it:
    it never inserts, updates or deletes a row."""

    __tablename__ = "sa_tenant_access_caps"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    sub_page_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("sub_pages.id", ondelete="RESTRICT"), nullable=True)
    item_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("sa_access_items.id", ondelete="CASCADE"), nullable=True)
    level: Mapped[str] = mapped_column(String, nullable=False, default="view", server_default=text("'view'"))
    granted_by: Mapped[str | None] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserPageAccess(Base):
    """One row = the Admin gave this User this level (view or edit) on this sub-page. No row = no access to it. The page
    is found through sub_pages.page_id. An Admin has no rows: an Admin has everything."""

    __tablename__ = "user_page_access"
    __table_args__ = (
        # Old rows (page_key set, one per page) are converted by the migration; page_key is kept only for rollback.
        UniqueConstraint("user_id", "page_key", name="uq_user_page_access_user_page"),
        UniqueConstraint("user_id", "sub_page_id", name="uq_user_page_access_user_sub_page"),
        CheckConstraint("level IN ('view', 'edit')", name="ck_user_page_access_level"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    # No database default on tenant_id here (unlike the older tables): nothing old writes this table, so a forgotten
    # tenant should fail loudly instead of being filed under the default tenant.
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sub_page_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sub_pages.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    level: Mapped[str] = mapped_column(String, nullable=False, default="edit", server_default=text("'edit'"))
    # OLD: a plain text page key with no foreign key. Empty for new rows; kept only so the migration can be rolled back.
    page_key: Mapped[str | None] = mapped_column(String, nullable=True)
    granted_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ResourceAssignment(Base):
    """One row = the Admin gave this User this record (an agent, a knowledge base, a phone number ...). A User sees
    only the records assigned to them (or created by them). Records that hang off a parent (calls of an agent) follow
    the parent."""

    __tablename__ = "resource_assignments"
    __table_args__ = (
        UniqueConstraint("user_id", "resource_type", "resource_id", name="uq_resource_assignments_user_resource"),
        Index("ix_resource_assignments_resource", "tenant_id", "resource_type", "resource_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    resource_type: Mapped[str] = mapped_column(String, nullable=False)  # one of RESOURCE_TYPES
    resource_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    assigned_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
