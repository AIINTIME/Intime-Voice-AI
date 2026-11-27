"""sa_tenant_page_access, and page audit actions with a snapshot

Revision ID: 8d3b6f1a4c27
Revises: 4f02aafadd32
Create Date: 2026-11-26

What the Super Admin switches on for a tenant, kept apart from the user-level `user_page_access`.

  1. `sa_tenant_page_access` (new): one row per tenant per page. A row means the tenant has that page, with read and write
     ('edit'). Foreign keys to tenants.id (ON DELETE CASCADE, so it never blocks the SaaS app deleting a tenant) and to
     pages.id (ON DELETE RESTRICT). Unique (tenant_id, page_id).
  2. `sa_audit_log.action` check now also allows 'page_enabled' and 'page_disabled'.
  3. `sa_audit_log.snapshot` (new, JSONB, nullable): the state of every page after a save. Older rows stay NULL.

Additive only. No SaaS table is changed. Owned by the Super Admin backend.

Rollback: `alembic downgrade -1`. The downgrade deletes the page_enabled and page_disabled audit rows first, because the
old check would reject them, then drops the snapshot column and the new table.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "8d3b6f1a4c27"
down_revision: Union[str, None] = "4f02aafadd32"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_ACTIONS = "action IN ('password_generated','password_regenerated','status_changed')"
NEW_ACTIONS = "action IN ('password_generated','password_regenerated','status_changed','page_enabled','page_disabled')"


def upgrade() -> None:
    op.create_table(
        "sa_tenant_page_access",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("page_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("level", sa.String(), server_default=sa.text("'edit'"), nullable=False),
        sa.Column("granted_by", sa.String(length=320), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_page_access_tenant_id", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["page_id"], ["pages.id"], name="fk_sa_tenant_page_access_page_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("tenant_id", "page_id", name="uq_sa_tenant_page_access_tenant_page"),
        sa.CheckConstraint("level IN ('view','edit')", name="ck_sa_tenant_page_access_level"),
    )
    op.create_index("idx_sa_tenant_page_access_tenant_id", "sa_tenant_page_access", ["tenant_id"])

    op.add_column("sa_audit_log", sa.Column("snapshot", postgresql.JSONB(), nullable=True))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", NEW_ACTIONS)


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action IN ('page_enabled','page_disabled')"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", OLD_ACTIONS)
    op.drop_column("sa_audit_log", "snapshot")

    op.drop_index("idx_sa_tenant_page_access_tenant_id", table_name="sa_tenant_page_access")
    op.drop_table("sa_tenant_page_access")
