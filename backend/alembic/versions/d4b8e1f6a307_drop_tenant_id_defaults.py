"""drop the default tenant from every tenant_id column

Revision ID: d4b8e1f6a307
Revises: c5f1a7d93e28
Create Date: 2026-11-24 20:00:00.000000

Multi-tenancy cleanup. The first tenant migration (6641fc7290ca) gave every `tenant_id` column
`DEFAULT '<Intime IT Services>'::uuid` so code that did not set a tenant yet kept working. Every insert now sets the tenant
(the code is checked by the isolation suites), and company sign-up creates real second tenants, so the default has to go:
a row that does not say which company it belongs to must be REFUSED, never silently filed under Intime.

What it does: `ALTER TABLE <t> ALTER COLUMN tenant_id DROP DEFAULT` on the 29 business tables and `users`, plus any other
table that still carries the default (looked up in the database). Nothing else changes: no row, no constraint, no index.

NOT touched: hh_events, hh_leads, hh_settings. A separate service (the website's lead and event capture, not in this
repository) writes them without a tenant, and today it relies on this default. Dropping it would make its inserts fail.
Drop them in a later revision once that service sets a tenant.

Rollback: `alembic downgrade -1` puts the default back on the same tables.
"""
from typing import Sequence, Union

from alembic import context, op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4b8e1f6a307'
down_revision: Union[str, None] = 'c5f1a7d93e28'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies of the values in app/models/tenant.py and of 6641fc7290ca.
DEFAULT_TENANT_ID = '5b27a0e0-f2bb-4843-b2a1-a66364e9f153'
DEFAULT_SQL = f"'{DEFAULT_TENANT_ID}'::uuid"

TABLES = [
    'agent_knowledge_bases', 'agent_routing_rules', 'agent_versions', 'agents', 'api_audit_log', 'api_idempotency_keys',
    'api_keys', 'calls', 'campaign_contacts', 'campaigns', 'contact_audit_logs', 'contacts', 'evaluators',
    'integration_deliveries', 'integrations', 'knowledge_bases', 'knowledge_documents', 'mcp_connections', 'phone_numbers',
    'playground_sessions', 'regression_run_results', 'regression_runs', 'regression_scenarios', 'scheduled_calls',
    'support_ticket_attachments', 'support_ticket_comments', 'support_ticket_events', 'support_tickets', 'tools',
    'users',
]
KEEP_DEFAULT = {'hh_events', 'hh_leads', 'hh_settings'}  # written by a separate service that sets no tenant (see above)


def _tables_to_change() -> list[str]:
    """The listed tables that exist, plus any other table whose tenant_id still has the default (online only)."""
    if context.is_offline_mode():  # rendering SQL only, cannot look at a database
        return list(TABLES)
    bind = op.get_bind()
    present = set(sa.inspect(bind).get_table_names())
    names = [t for t in TABLES if t in present]
    rows = bind.execute(sa.text(
        "select table_name from information_schema.columns "
        "where table_schema = 'public' and column_name = 'tenant_id' and column_default is not null"
    )).fetchall()
    for (table,) in rows:
        if table not in names and table not in KEEP_DEFAULT:
            names.append(table)
    return names


def upgrade() -> None:
    for table in _tables_to_change():
        op.execute(sa.text(f'ALTER TABLE "{table}" ALTER COLUMN tenant_id DROP DEFAULT'))


def downgrade() -> None:
    for table in _tables_to_change():
        op.execute(sa.text(f'ALTER TABLE "{table}" ALTER COLUMN tenant_id SET DEFAULT {DEFAULT_SQL}'))
