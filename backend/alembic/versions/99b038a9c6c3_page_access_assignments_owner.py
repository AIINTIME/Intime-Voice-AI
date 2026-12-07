"""page access, record assignments, record creator, and the one-super-admin rule

Revision ID: 99b038a9c6c3
Revises: 6641fc7290ca
Create Date: 2026-11-23 15:00:00.000000

Multi-tenancy, step 2 (finishes Phase 1). Additive only: two new tables, one new nullable column on 11 tables, and one
index. No existing value is changed except the new `created_by_user_id`, which is filled in below.

  1. `user_page_access`: which pages an Admin let a User open.
  2. `resource_assignments`: which records an Admin gave a User.
  3. `created_by_user_id` (nullable FK to users, ON DELETE SET NULL, indexed) on the 11 root resources. Existing rows
     get the one admin. With no admin (a fresh empty database) it stays NULL.
  4. A partial unique index so the database can hold at most one `super_admin` row.

Guard: if the database has users it must have exactly one admin and at most one super_admin, or the migration stops
before changing anything. A brand-new empty database passes.

Rollback: `alembic downgrade -1` drops only what this revision added.
"""
from typing import Sequence, Union

from alembic import context, op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '99b038a9c6c3'
down_revision: Union[str, None] = '6641fc7290ca'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The root resources an Admin can assign to a User (and that remember who created them).
OWNED_TABLES = [
    'agent_routing_rules',
    'agents',
    'campaigns',
    'contacts',
    'evaluators',
    'integrations',
    'knowledge_bases',
    'phone_numbers',
    'regression_scenarios',
    'support_tickets',
    'tools',
]


def _guard() -> None:
    if context.is_offline_mode():
        return
    bind = op.get_bind()
    users = bind.execute(sa.text('select count(*) from users')).scalar()
    admins = bind.execute(sa.text("select count(*) from users where role = 'admin'")).scalar()
    supers = bind.execute(sa.text("select count(*) from users where role = 'super_admin'")).scalar()
    if users and admins != 1:
        raise RuntimeError(
            f'Refusing to migrate: expected exactly 1 admin user, found {admins} (of {users} users). '
            'Nothing was changed. Decide which account owns the existing data, then run again.'
        )
    if supers > 1:
        raise RuntimeError(
            f'Refusing to migrate: found {supers} super_admin users, at most 1 is allowed. Nothing was changed.'
        )


def upgrade() -> None:
    _guard()

    op.create_table(
        'user_page_access',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('tenant_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('page_key', sa.String(), nullable=False),
        sa.Column('granted_by', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['granted_by'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'page_key', name='uq_user_page_access_user_page'),
    )
    op.create_index('ix_user_page_access_tenant_id', 'user_page_access', ['tenant_id'])
    op.create_index('ix_user_page_access_user_id', 'user_page_access', ['user_id'])

    op.create_table(
        'resource_assignments',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('tenant_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('resource_type', sa.String(), nullable=False),
        sa.Column('resource_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('assigned_by', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['assigned_by'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'resource_type', 'resource_id', name='uq_resource_assignments_user_resource'),
    )
    op.create_index('ix_resource_assignments_tenant_id', 'resource_assignments', ['tenant_id'])
    op.create_index('ix_resource_assignments_user_id', 'resource_assignments', ['user_id'])
    op.create_index(
        'ix_resource_assignments_resource', 'resource_assignments', ['tenant_id', 'resource_type', 'resource_id']
    )

    for table in OWNED_TABLES:
        op.add_column(table, sa.Column('created_by_user_id', postgresql.UUID(as_uuid=True), nullable=True))
        op.create_foreign_key(
            f'fk_{table}_created_by_user_id', table, 'users', ['created_by_user_id'], ['id'], ondelete='SET NULL'
        )
        op.create_index(f'ix_{table}_created_by_user_id', table, ['created_by_user_id'])
        op.execute(
            f"update {table} set created_by_user_id = "
            f"(select id from users where role = 'admin' order by created_at limit 1)"
        )

    op.create_index(
        'uq_users_single_super_admin', 'users', ['role'], unique=True, postgresql_where=sa.text("role = 'super_admin'")
    )


def downgrade() -> None:
    op.drop_index('uq_users_single_super_admin', table_name='users')

    for table in reversed(OWNED_TABLES):
        op.drop_index(f'ix_{table}_created_by_user_id', table_name=table)
        op.drop_constraint(f'fk_{table}_created_by_user_id', table, type_='foreignkey')
        op.drop_column(table, 'created_by_user_id')

    op.drop_index('ix_resource_assignments_resource', table_name='resource_assignments')
    op.drop_index('ix_resource_assignments_user_id', table_name='resource_assignments')
    op.drop_index('ix_resource_assignments_tenant_id', table_name='resource_assignments')
    op.drop_table('resource_assignments')

    op.drop_index('ix_user_page_access_user_id', table_name='user_page_access')
    op.drop_index('ix_user_page_access_tenant_id', table_name='user_page_access')
    op.drop_table('user_page_access')
