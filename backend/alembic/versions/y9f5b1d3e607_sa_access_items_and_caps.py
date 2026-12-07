"""sa_access_items and sa_tenant_access_caps: the tabs and buttons of a sub-page, and the View caps the Super Admin sets on them

Revision ID: y9f5b1d3e607
Revises: 8121b65dfe16
Create Date: 2026-12-05

The same three levels as pages and sub-pages, each with an id and a foreign key to its parent:

    pages  >  sub_pages  >  sa_access_items (a tab or a button)

  sa_access_items (new, platform-wide, no tenant_id, owned by the Super Admin)
    id           primary key. Fixed ids (uuid5, the same namespace as `pages` and `sub_pages`), so every database holds the same ids.
    key          unique, never reused. Text such as 'agent_studio.agents.tab.voice_models'. The tenant app refers to an item by key.
    name         the label on the Enable Modules screen
    kind         'tab' or 'action'
    sub_page_id  foreign key to sub_pages.id (ON DELETE RESTRICT). The parent.
    sort_order, is_active   display order. is_active = false retires an item and keeps its history.
  Seeded with the 8 agent builder tabs and the 3 buttons under 'agent_studio.agents'. Nothing else.

  sa_tenant_access_caps (new, owned by the Super Admin): what the Super Admin lowered to View for a tenant, below the module level
    (sa_tenant_page_access.level keeps the module level)
    id, tenant_id (FK tenants.id, ON DELETE CASCADE, so it never blocks the SaaS app deleting a tenant)
    sub_page_id  FK sub_pages.id (RESTRICT)   exactly one of these two is set (check)
    item_id      FK sa_access_items.id (CASCADE)
    level        always 'view'. A row means View. No row means no cap (Edit, still limited by the levels above it).
    granted_by, created_at, updated_at
    Unique (tenant_id, sub_page_id) and (tenant_id, item_id).

`pages`, `sub_pages` and every other SaaS table are not changed. The only link is a foreign key from the two new tables.

The same revision lets sa_audit_log accept one new action: access_level_changed. sa_audit_category() is replaced so that it files the
action under "access" (the same group as page_enabled and page_disabled). Only that one line of the function differs from the version
in revision p8b3d5f7a621. The allowed list is read from the live constraint (the same way revision t5b1d7f9a263 does it), so no
earlier action is lost.

Additive only. Rollback: `alembic downgrade -1`. It drops both new tables (the caps are lost, so the tenant is back to Edit everywhere),
puts the old category function back, and puts the old action check back as NOT VALID. NOT VALID is deliberate: sa_audit_log is append-only,
so audit rows already written with access_level_changed stay, and the old rule applies to new rows only.
"""
import re
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "y9f5b1d3e607"
down_revision: Union[str, None] = "8121b65dfe16"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The same namespace as revision c5f1a7d93e28 (pages and sub_pages), so ids are the same in every database.
ID_NAMESPACE = uuid.UUID("5d0a8f4e-2f0c-4a77-9d3b-6c1e1b7a9f10")
PARENT_SUB_PAGE = "agent_studio.agents"
NEW_ACTIONS = ("access_level_changed",)

# (key, name, kind), in display order.
ITEMS = (
    ("agent_studio.agents.tab.basic_settings", "Basic Settings", "tab"),
    ("agent_studio.agents.tab.voice_models", "Voice & Models", "tab"),
    ("agent_studio.agents.tab.tools", "Tools", "tab"),
    ("agent_studio.agents.tab.transfers", "Transfers", "tab"),
    ("agent_studio.agents.tab.advanced_settings", "Advanced Settings", "tab"),
    ("agent_studio.agents.tab.background_audio", "Background Audio", "tab"),
    ("agent_studio.agents.tab.post_call_analysis", "Post-Call Analysis", "tab"),
    ("agent_studio.agents.tab.advanced_analytics", "Advanced Analytics", "tab"),
    ("agent_studio.agents.action.test_agent", "Test Agent", "action"),
    ("agent_studio.agents.action.publish", "Publish and Unpublish", "action"),
    ("agent_studio.agents.action.revert_version", "Revert to a version", "action"),
)

# The category function as revision p8b3d5f7a621 made it, with one change: access_level_changed is in the 'access' line.
_CATEGORY_BODY = r"""
    SELECT CASE
        WHEN a IN ('password_generated', 'password_regenerated', 'status_changed', 'password_emailed', 'password_email_failed') THEN 'tenant'
        WHEN a IN ({access}) OR a LIKE '%\_access\_denied' THEN 'access'
        WHEN a LIKE '%\_palloc\_limit' OR a LIKE '%\_palloc\_unit' OR a LIKE '%\_balance\_updated' THEN 'tokens'
        WHEN a LIKE '%\_palloc\_%' OR a LIKE '%\_alloc\_%' THEN 'allocation'
        WHEN a LIKE '%\_key\_%' OR a LIKE '%\_cred\_%' OR a LIKE '%\_credit\_%' THEN 'key'
        WHEN a LIKE '%\_model\_%' THEN 'model'
        WHEN a LIKE '%\_provider\_%' OR a LIKE '%\_version\_%' THEN 'provider'
        WHEN a IN ('change_refused', 'audit_exported') THEN 'audit'
        ELSE 'other'
    END
"""


def _category_function(access: str) -> str:
    return "CREATE OR REPLACE FUNCTION sa_audit_category(a text) RETURNS text LANGUAGE sql IMMUTABLE AS $$" + _CATEGORY_BODY.format(access=access) + "$$"


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    parent_id = op.get_bind().execute(sa.text("SELECT id FROM sub_pages WHERE key = :k"), {"k": PARENT_SUB_PAGE}).scalar_one_or_none()
    if parent_id is None:
        raise RuntimeError(f"sub_pages has no row '{PARENT_SUB_PAGE}'. The pages and sub_pages catalogue (revision c5f1a7d93e28) must exist first.")

    items = op.create_table(
        "sa_access_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("key", sa.String(length=200), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("sub_page_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_sa_access_items"),
        sa.UniqueConstraint("key", name="uq_sa_access_items_key"),
        sa.CheckConstraint("kind IN ('tab','action')", name="ck_sa_access_items_kind"),
        sa.ForeignKeyConstraint(["sub_page_id"], ["sub_pages.id"], name="fk_sa_access_items_sub_page_id", ondelete="RESTRICT"),
    )
    op.create_index("idx_sa_access_items_sub_page_id", "sa_access_items", ["sub_page_id"])
    op.bulk_insert(
        items,
        [
            {
                "id": uuid.uuid5(ID_NAMESPACE, f"access_item:{key}"),
                "key": key,
                "name": name,
                "kind": kind,
                "sub_page_id": parent_id,
                "sort_order": (index + 1) * 10,
                "is_active": True,
            }
            for index, (key, name, kind) in enumerate(ITEMS)
        ],
    )

    op.create_table(
        "sa_tenant_access_caps",
        sa.Column("id", sa.UUID(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("sub_page_id", sa.UUID(), nullable=True),
        sa.Column("item_id", sa.UUID(), nullable=True),
        sa.Column("level", sa.String(), server_default=sa.text("'view'"), nullable=False),
        sa.Column("granted_by", sa.String(length=320), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_sa_tenant_access_caps"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_access_caps_tenant_id", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sub_page_id"], ["sub_pages.id"], name="fk_sa_tenant_access_caps_sub_page_id", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["item_id"], ["sa_access_items.id"], name="fk_sa_tenant_access_caps_item_id", ondelete="CASCADE"),
        sa.UniqueConstraint("tenant_id", "sub_page_id", name="uq_sa_tenant_access_caps_tenant_sub_page"),
        sa.UniqueConstraint("tenant_id", "item_id", name="uq_sa_tenant_access_caps_tenant_item"),
        sa.CheckConstraint("level IN ('view')", name="ck_sa_tenant_access_caps_level"),
        sa.CheckConstraint("(sub_page_id IS NOT NULL) <> (item_id IS NOT NULL)", name="ck_sa_tenant_access_caps_one_target"),
    )
    op.create_index("idx_sa_tenant_access_caps_tenant_id", "sa_tenant_access_caps", ["tenant_id"])

    op.execute(sa.text(_category_function("'page_enabled', 'page_disabled', 'access_level_changed'")))
    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    # NOT VALID: the audit log cannot be edited, so old access_level_changed rows stay. Only new rows are checked.
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))
    op.execute(sa.text(_category_function("'page_enabled', 'page_disabled'")))
    op.drop_index("idx_sa_tenant_access_caps_tenant_id", table_name="sa_tenant_access_caps")
    op.drop_table("sa_tenant_access_caps")
    op.drop_index("idx_sa_access_items_sub_page_id", table_name="sa_access_items")
    op.drop_table("sa_access_items")
