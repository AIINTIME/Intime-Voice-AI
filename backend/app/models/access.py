import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

# The 15 sidebar pages an Admin can switch on for a User (frontend/src/config/nav.ts). Stored as plain strings so a new
# page is a code change, not a migration. Validate against this tuple in the service layer. Admin always has all of them.
PAGE_KEYS = (
    "dashboard",
    "agent_studio",
    "second_brain",
    "telephony",
    "call_history",
    "contacts",
    "outbound_campaigns",
    "campaign_results",
    "campaign_management",
    "simulation",
    "evaluations",
    "integrations",
    "developers",
    "customer_support",
    "settings",
)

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


class UserPageAccess(Base):
    """One row = the Admin let this User open this page. No row = the page is hidden and blocked for them."""

    __tablename__ = "user_page_access"
    __table_args__ = (UniqueConstraint("user_id", "page_key", name="uq_user_page_access_user_page"),)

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
    page_key: Mapped[str] = mapped_column(String, nullable=False)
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
