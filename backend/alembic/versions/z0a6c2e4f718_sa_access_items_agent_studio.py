"""sa_access_items: the buttons of the Tools, Knowledge Base and Regression Tests sub-pages, and three more under Agents

Revision ID: z0a6c2e4f718
Revises: y9f5b1d3e607
Create Date: 2026-12-05

Adds 15 rows to sa_access_items so the Super Admin can set Edit or View on every button of the Agent Studio. Each row is a button
that exists on a tenant screen and has a server route behind it. Reads (lists, Query, Run History) are not items: they stay open at View.

    agent_studio.agents            New Agent, Edit name and category, Delete agent         (3, after the 11 rows of y9f5b1d3e607)
    agent_studio.tools             New tool, Edit tool, Delete tool, Test tool              (4)
    agent_studio.knowledge_base    New collection, Delete collection, Upload documents, Delete documents   (4)
    agent_studio.regression_tests  New scenario, Build scenario, Delete scenario, Run suite (4)

Fixed ids (uuid5, same namespace and name pattern as revision y9f5b1d3e607), every row points at its sub_pages row, kind 'action'.
No table changes. The tenant app refers to a row by key, and a View cap on a row it does not check yet changes nothing for the tenant.

Rollback: `alembic downgrade -1`. It deletes the 15 rows. Caps on them go with them (ON DELETE CASCADE), so those buttons are back to Edit.
"""
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "z0a6c2e4f718"
down_revision: Union[str, None] = "y9f5b1d3e607"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ID_NAMESPACE = uuid.UUID("5d0a8f4e-2f0c-4a77-9d3b-6c1e1b7a9f10")

# (sub-page key, [(item key, name)]). All kind 'action'. Display order continues after the existing rows.
GROUPS = (
    (
        "agent_studio.agents",
        (
            ("agent_studio.agents.action.new_agent", "New Agent"),
            ("agent_studio.agents.action.edit_details", "Edit name and category"),
            ("agent_studio.agents.action.delete_agent", "Delete agent"),
        ),
    ),
    (
        "agent_studio.tools",
        (
            ("agent_studio.tools.action.new_tool", "New tool"),
            ("agent_studio.tools.action.edit_tool", "Edit tool"),
            ("agent_studio.tools.action.delete_tool", "Delete tool"),
            ("agent_studio.tools.action.test_tool", "Test tool"),
        ),
    ),
    (
        "agent_studio.knowledge_base",
        (
            ("agent_studio.knowledge_base.action.new_collection", "New collection"),
            ("agent_studio.knowledge_base.action.delete_collection", "Delete collection"),
            ("agent_studio.knowledge_base.action.upload_documents", "Upload documents"),
            ("agent_studio.knowledge_base.action.delete_documents", "Delete documents"),
        ),
    ),
    (
        "agent_studio.regression_tests",
        (
            ("agent_studio.regression_tests.action.new_scenario", "New scenario"),
            ("agent_studio.regression_tests.action.build_scenario", "Build scenario"),
            ("agent_studio.regression_tests.action.delete_scenario", "Delete scenario"),
            ("agent_studio.regression_tests.action.run_suite", "Run suite"),
        ),
    ),
)
KEYS = tuple(key for _sub_page, items in GROUPS for key, _name in items)


def upgrade() -> None:
    bind = op.get_bind()
    parents = {}
    for sub_page_key, _items in GROUPS:
        parent_id = bind.execute(sa.text("SELECT id FROM sub_pages WHERE key = :k"), {"k": sub_page_key}).scalar_one_or_none()
        if parent_id is None:
            raise RuntimeError(f"sub_pages has no row '{sub_page_key}'. The pages and sub_pages catalogue (revision c5f1a7d93e28) must exist first.")
        parents[sub_page_key] = parent_id

    # The existing rows are 10, 20 ... 110. These continue at 120, 130 ... so the order on screen is stable.
    start = bind.execute(sa.text("SELECT COALESCE(MAX(sort_order), 0) FROM sa_access_items")).scalar_one()
    insert = sa.text(
        "INSERT INTO sa_access_items (id, key, name, kind, sub_page_id, sort_order, is_active) "
        "VALUES (:id, :key, :name, 'action', :sub_page_id, :sort_order, true) ON CONFLICT (key) DO NOTHING"
    )
    order = start
    for sub_page_key, items in GROUPS:
        for key, name in items:
            order += 10
            bind.execute(
                insert,
                {"id": uuid.uuid5(ID_NAMESPACE, f"access_item:{key}"), "key": key, "name": name, "sub_page_id": parents[sub_page_key], "sort_order": order},
            )


def downgrade() -> None:
    op.get_bind().execute(sa.text("DELETE FROM sa_access_items WHERE key = ANY(:keys)"), {"keys": list(KEYS)})
