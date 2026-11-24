"""pages and sub_pages catalogue, and an access level on user_page_access

Revision ID: c5f1a7d93e28
Revises: b30c2efd9711
Create Date: 2026-11-24 18:00:00.000000

Per-page and per-sub-page access levels (No access / View / Edit). Additive, in one transaction.

  1. `pages` (new, platform-wide, no tenant_id): one row per sidebar page. 15 rows.
  2. `sub_pages` (new, platform-wide, no tenant_id): one row per tab or sub-page, pointing at its page. 36 rows.
     Both are filled from the frozen list below with fixed ids (uuid5), so every database holds the same ids.
  3. `user_page_access` gets `sub_page_id` (FK to sub_pages) and `level` ('view' or 'edit'); `page_key` becomes optional.
  4. Existing grants are converted: each old row (one per page) becomes one row per grantable sub-page of that page, at
     'edit', which is exactly the access the User has today. Old rows that name no grantable sub-page (an unknown key, or
     the Admin-only Developers page, which never gave a User anything on the server) are removed.
  5. `sub_page_id` becomes required; unique (user_id, sub_page_id); level check.

Rollback: `alembic downgrade -1`. Old page-level rows are rebuilt from the sub-page rows. Only pages where the User has at
least one sub-page at 'edit' come back (a View-only grant has no old equivalent and is dropped, the safe direction).
The old `page_key` text column is kept by this revision and is empty for converted rows; a later cleanup revision drops it.
"""
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c5f1a7d93e28'
down_revision: Union[str, None] = 'b30c2efd9711'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copy of app/models/catalogue.py at the time of this revision (tests/test_catalogue.py keeps the two in step).
# (page key, name, admin_only, [(sub-page key, name, admin_only, server_enforced), ...])
ID_NAMESPACE = uuid.UUID("5d0a8f4e-2f0c-4a77-9d3b-6c1e1b7a9f10")
CATALOGUE = [
    ('dashboard', 'Dashboard', False, [
        ('dashboard.main', 'Dashboard', False, True),
    ]),
    ('agent_studio', 'Agent Studio', False, [
        ('agent_studio.agents', 'Agents', False, True),
        ('agent_studio.tools', 'Tools', False, True),
        ('agent_studio.knowledge_base', 'Knowledge Base', False, True),
        ('agent_studio.regression_tests', 'Regression Tests', False, True),
    ]),
    ('second_brain', 'Second Brain', False, [
        ('second_brain.telephone_gpt', 'Telephone GPT', False, False),
        ('second_brain.prompt_builder', 'Prompt Builder', False, False),
        ('second_brain.persona_builder', 'Persona Builder', False, False),
        ('second_brain.template_builders', 'Template Builders', False, False),
    ]),
    ('telephony', 'Telephony', False, [
        ('telephony.phone_numbers', 'Phone Numbers', False, True),
        ('telephony.agent_mapping', 'Agent Mapping', False, True),
    ]),
    ('call_history', 'Call History', False, [
        ('call_history.calls', 'Calls', False, True),
        ('call_history.bulk_and_scheduled', 'Bulk and Scheduled Calls', False, True),
        ('call_history.export', 'Export', False, True),
    ]),
    ('contacts', 'Contacts', False, [
        ('contacts.main', 'Contacts', False, True),
    ]),
    ('outbound_campaigns', 'Outbound Campaigns', False, [
        ('outbound_campaigns.main', 'Outbound Campaigns', False, True),
    ]),
    ('campaign_results', 'Campaign Results', False, [
        ('campaign_results.main', 'Campaign Results', False, True),
    ]),
    ('campaign_management', 'Campaign Management', False, [
        ('campaign_management.main', 'Campaign Management', False, False),
    ]),
    ('simulation', 'Simulation', False, [
        ('simulation.main', 'Simulation', False, False),
    ]),
    ('evaluations', 'Evaluations', False, [
        ('evaluations.evaluators', 'Evaluators', False, True),
        ('evaluations.results', 'Results', False, True),
        ('evaluations.audit_logs', 'Audit Logs', True, True),
    ]),
    ('integrations', 'Integrations', False, [
        ('integrations.main', 'Integrations', False, True),
    ]),
    ('developers', 'Developers', True, [
        ('developers.api_keys', 'API Keys', True, True),
        ('developers.mcp', 'MCP', True, True),
    ]),
    ('customer_support', 'Customer Support', False, [
        ('customer_support.main', 'Customer Support', False, True),
    ]),
    ('settings', 'Settings', False, [
        ('settings.organization', 'Organization', False, False),
        ('settings.database_setup', 'Database Setup', True, False),
        ('settings.users_access', 'Users & Access', True, True),
        ('settings.security', 'Security', False, False),
        ('settings.data_compliance', 'Data Compliance', False, False),
        ('settings.notifications', 'Notifications', False, False),
        ('settings.personalization', 'Personalization', False, False),
        ('settings.model_ai', 'Model & AI Preferences', False, False),
        ('settings.connectors_plugins', 'Connectors & Plugins', False, False),
        ('settings.billing_usage', 'Billing & Usage', False, False),
    ]),
]


def _page_id(key: str) -> uuid.UUID:
    return uuid.uuid5(ID_NAMESPACE, f"page:{key}")


def _sub_page_id(key: str) -> uuid.UUID:
    return uuid.uuid5(ID_NAMESPACE, f"sub_page:{key}")


def upgrade() -> None:
    pages = op.create_table(
        'pages',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('key', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('sort_order', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('admin_only', sa.Boolean(), server_default=sa.text('false'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('key', name='uq_pages_key'),
    )
    sub_pages = op.create_table(
        'sub_pages',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('page_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('key', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('sort_order', sa.Integer(), server_default=sa.text('0'), nullable=False),
        sa.Column('admin_only', sa.Boolean(), server_default=sa.text('false'), nullable=False),
        sa.Column('server_enforced', sa.Boolean(), server_default=sa.text('true'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['page_id'], ['pages.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('key', name='uq_sub_pages_key'),
    )
    op.create_index('ix_sub_pages_page_id', 'sub_pages', ['page_id'])

    page_rows, sub_rows = [], []
    for page_order, (page_key, page_name, page_admin_only, subs) in enumerate(CATALOGUE):
        page_rows.append({'id': _page_id(page_key), 'key': page_key, 'name': page_name, 'sort_order': page_order, 'admin_only': page_admin_only})
        for sub_order, (sub_key, sub_name, sub_admin_only, enforced) in enumerate(subs):
            sub_rows.append({
                'id': _sub_page_id(sub_key), 'page_id': _page_id(page_key), 'key': sub_key, 'name': sub_name,
                'sort_order': sub_order, 'admin_only': sub_admin_only, 'server_enforced': enforced,
            })
    op.bulk_insert(pages, page_rows)
    op.bulk_insert(sub_pages, sub_rows)

    op.add_column('user_page_access', sa.Column('sub_page_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column('user_page_access', sa.Column('level', sa.String(), server_default=sa.text("'edit'"), nullable=False))
    op.alter_column('user_page_access', 'page_key', existing_type=sa.String(), nullable=True)

    # Convert every old grant: one row per grantable sub-page of the old page, at 'edit' (today's behaviour).
    op.execute(sa.text(
        "INSERT INTO user_page_access (id, tenant_id, user_id, sub_page_id, level, granted_by, created_at) "
        "SELECT gen_random_uuid(), u.tenant_id, u.user_id, s.id, 'edit', u.granted_by, u.created_at "
        "FROM user_page_access u "
        "JOIN pages p ON p.key = u.page_key "
        "JOIN sub_pages s ON s.page_id = p.id AND s.admin_only = false "
        "WHERE u.sub_page_id IS NULL"
    ))
    # the old rows, now replaced (or naming nothing grantable)
    op.execute(sa.text("DELETE FROM user_page_access WHERE sub_page_id IS NULL"))

    op.alter_column('user_page_access', 'sub_page_id', existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.create_foreign_key('fk_user_page_access_sub_page_id', 'user_page_access', 'sub_pages', ['sub_page_id'], ['id'], ondelete='RESTRICT')
    op.create_index('ix_user_page_access_sub_page_id', 'user_page_access', ['sub_page_id'])
    op.create_unique_constraint('uq_user_page_access_user_sub_page', 'user_page_access', ['user_id', 'sub_page_id'])
    op.create_check_constraint('ck_user_page_access_level', 'user_page_access', "level IN ('view', 'edit')")


def downgrade() -> None:
    # Rebuild the old one-row-per-page grants from the sub-page rows (only pages with at least one 'edit' sub-page).
    op.execute(sa.text("DELETE FROM user_page_access WHERE level <> 'edit'"))
    # keep ONE row per User and page (the old unique rule allows only one), then name the page on it
    op.execute(sa.text(
        "DELETE FROM user_page_access a USING sub_pages sa, user_page_access b, sub_pages sb "
        "WHERE a.sub_page_id = sa.id AND b.sub_page_id = sb.id AND a.user_id = b.user_id "
        "AND sa.page_id = sb.page_id AND a.id > b.id"
    ))
    op.execute(sa.text(
        "UPDATE user_page_access u SET page_key = p.key "
        "FROM sub_pages s JOIN pages p ON p.id = s.page_id WHERE s.id = u.sub_page_id"
    ))
    op.drop_constraint('ck_user_page_access_level', 'user_page_access', type_='check')
    op.drop_constraint('uq_user_page_access_user_sub_page', 'user_page_access', type_='unique')
    op.drop_index('ix_user_page_access_sub_page_id', table_name='user_page_access')
    op.drop_constraint('fk_user_page_access_sub_page_id', 'user_page_access', type_='foreignkey')
    op.drop_column('user_page_access', 'level')
    op.drop_column('user_page_access', 'sub_page_id')
    op.alter_column('user_page_access', 'page_key', existing_type=sa.String(), nullable=False)
    op.drop_index('ix_sub_pages_page_id', table_name='sub_pages')
    op.drop_table('sub_pages')
    op.drop_table('pages')
