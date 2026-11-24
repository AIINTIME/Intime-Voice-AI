"""tenants table, default tenant, and tenant_id on every business table

Revision ID: 6641fc7290ca
Revises: f3d7b1a9c582
Create Date: 2026-11-23 10:00:00.000000

Multi-tenancy, step 1 (Release 1). Additive only: no row is changed except that it gains a tenant_id, and
nothing is dropped. Application behaviour does not change.

What it does, in one transaction (if anything fails, nothing is applied):
  1. Creates `tenants` and inserts the one existing tenant, "Intime IT Services", with a fixed id.
  2. Adds `tenant_id` to every business table (and the three hh_* tables written by a separate service):
     NOT NULL, `DEFAULT '<default tenant>'::uuid`, foreign key to tenants.id (ON DELETE RESTRICT), indexed.
     Every existing row is thereby stamped with the default tenant. On PostgreSQL 11+ adding a column with a
     constant default does not rewrite the table.
  3. `users.tenant_id` is the same but nullable, and stays NULL for the Super Admin; a check constraint
     (ck_users_tenant_required) requires a tenant for every other role.

The DEFAULT is deliberate. Today's code does not set a tenant when it inserts, and the hh_* writer is a separate
service we do not control; with the default their inserts keep working and land in the default tenant. Drop the
defaults once the code sets the tenant explicitly, and before a second real tenant is onboarded.

Guard: if the database has users, it must have exactly one admin, or the migration stops before changing anything.
A brand-new empty database (no users) is allowed through.

Rollback: `alembic downgrade -1` drops only what this revision added.
"""
from typing import Sequence, Union

from alembic import context, op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '6641fc7290ca'
down_revision: Union[str, None] = 'f3d7b1a9c582'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies of the values in app/models/tenant.py. A migration must not import app code that can change later.
DEFAULT_TENANT_ID = '5b27a0e0-f2bb-4843-b2a1-a66364e9f153'
DEFAULT_TENANT_NAME = 'Intime IT Services'
DEFAULT_TENANT_SLUG = 'intime-it-services'
DEFAULT_SQL = f"'{DEFAULT_TENANT_ID}'::uuid"

# Business tables that get a required tenant_id (users is handled separately because the Super Admin has none).
TENANT_TABLES = [
    'agent_knowledge_bases',
    'agent_routing_rules',
    'agent_versions',
    'agents',
    'api_audit_log',
    'api_idempotency_keys',
    'api_keys',
    'calls',
    'campaign_contacts',
    'campaigns',
    'contact_audit_logs',
    'contacts',
    'evaluators',
    'integration_deliveries',
    'integrations',
    'knowledge_bases',
    'knowledge_documents',
    'mcp_connections',
    'phone_numbers',
    'playground_sessions',
    'regression_run_results',
    'regression_runs',
    'regression_scenarios',
    'scheduled_calls',
    'support_ticket_attachments',
    'support_ticket_comments',
    'support_ticket_events',
    'support_tickets',
    'tools',
]

# Written by a separate service, no model in this repo. Only touched if present, so a database without them
# (a fresh dev database, for instance) still migrates.
EXTERNAL_TABLES = ['hh_events', 'hh_leads', 'hh_settings']


def _existing_external_tables() -> list[str]:
    if context.is_offline_mode():  # rendering SQL only, cannot look at a database: assume they exist
        return list(EXTERNAL_TABLES)
    present = set(sa.inspect(op.get_bind()).get_table_names())
    return [t for t in EXTERNAL_TABLES if t in present]


def _guard_admin_count() -> None:
    if context.is_offline_mode():
        return
    bind = op.get_bind()
    users = bind.execute(sa.text('select count(*) from users')).scalar()
    admins = bind.execute(sa.text("select count(*) from users where role = 'admin'")).scalar()
    if users and admins != 1:
        raise RuntimeError(
            f'Refusing to migrate: expected exactly 1 admin user, found {admins} (of {users} users). '
            'Nothing was changed. Decide which account owns the existing data, then run again.'
        )


def _add_required_tenant_id(table: str) -> None:
    op.add_column(
        table,
        sa.Column('tenant_id', postgresql.UUID(as_uuid=True), nullable=False, server_default=sa.text(DEFAULT_SQL)),
    )
    op.create_foreign_key(f'fk_{table}_tenant_id', table, 'tenants', ['tenant_id'], ['id'], ondelete='RESTRICT')
    op.create_index(f'ix_{table}_tenant_id', table, ['tenant_id'])


def _drop_tenant_id(table: str) -> None:
    op.drop_index(f'ix_{table}_tenant_id', table_name=table)
    op.drop_constraint(f'fk_{table}_tenant_id', table, type_='foreignkey')
    op.drop_column(table, 'tenant_id')


def upgrade() -> None:
    _guard_admin_count()

    op.create_table(
        'tenants',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('slug', sa.String(), nullable=False),
        sa.Column('status', sa.String(), server_default='active', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.CheckConstraint("status in ('onboarding', 'active', 'suspended')", name='ck_tenants_status'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_tenants_slug', 'tenants', ['slug'], unique=True)
    op.execute(
        f"insert into tenants (id, name, slug, status) "
        f"values ('{DEFAULT_TENANT_ID}', '{DEFAULT_TENANT_NAME}', '{DEFAULT_TENANT_SLUG}', 'active')"
    )

    for table in TENANT_TABLES + _existing_external_tables():
        _add_required_tenant_id(table)

    # users: nullable, because the Super Admin has no tenant. Everyone else is stamped with the default tenant.
    op.add_column('users', sa.Column('tenant_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.execute(f"update users set tenant_id = '{DEFAULT_TENANT_ID}' where role <> 'super_admin'")
    op.alter_column('users', 'tenant_id', server_default=sa.text(DEFAULT_SQL))
    op.create_foreign_key('fk_users_tenant_id', 'users', 'tenants', ['tenant_id'], ['id'], ondelete='RESTRICT')
    op.create_index('ix_users_tenant_id', 'users', ['tenant_id'])
    op.create_check_constraint('ck_users_tenant_required', 'users', "role = 'super_admin' or tenant_id is not null")


def downgrade() -> None:
    op.drop_constraint('ck_users_tenant_required', 'users', type_='check')
    _drop_tenant_id('users')

    for table in reversed(TENANT_TABLES + _existing_external_tables()):
        _drop_tenant_id(table)

    op.drop_index('ix_tenants_slug', table_name='tenants')
    op.drop_table('tenants')
