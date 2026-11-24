"""remove the Super Admin role: this application has only Admin and User

Revision ID: e87b3bca6200
Revises: 99b038a9c6c3
Create Date: 2026-11-23 18:00:00.000000

The platform's Super Admin is a separate application, so the role does not exist in this one.

  1. DELETES the `super_admin` user row (there is at most one). Rows that hang off it go with it: its refresh tokens,
     consent records and linked logins (ON DELETE CASCADE). Records it created (created_by_user_id) keep existing
     with the creator cleared (ON DELETE SET NULL); there are none today.
  2. Drops the one-super-admin index and the "tenant required unless super_admin" check.
  3. `users.tenant_id` becomes required (every remaining row already has one; if one does not, the migration fails
     and changes nothing).
  4. `ck_users_role` now allows only 'admin' and 'user'.

THIS DELETES DATA. Take a database snapshot first. The downgrade restores the old SCHEMA (role check, nullable
tenant, index) but cannot bring the deleted row back: restore the snapshot for that.

Guard: it refuses to run if there is more than one super_admin row, or if any other row has an unexpected role.
"""
from typing import Sequence, Union

from alembic import context, op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e87b3bca6200'
down_revision: Union[str, None] = '99b038a9c6c3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _guard() -> None:
    if context.is_offline_mode():
        return
    bind = op.get_bind()
    supers = bind.execute(sa.text("select count(*) from users where role = 'super_admin'")).scalar()
    others = bind.execute(sa.text("select count(*) from users where role not in ('super_admin', 'admin', 'user')")).scalar()
    if supers > 1:
        raise RuntimeError(f'Refusing to migrate: found {supers} super_admin users, expected at most 1. Nothing was changed.')
    if others:
        raise RuntimeError(f'Refusing to migrate: {others} users have a role other than admin, user or super_admin. Nothing was changed.')


def upgrade() -> None:
    _guard()
    op.execute("delete from users where role = 'super_admin'")
    op.drop_index('uq_users_single_super_admin', table_name='users')
    op.drop_constraint('ck_users_tenant_required', 'users', type_='check')
    op.alter_column('users', 'tenant_id', nullable=False)
    op.drop_constraint('ck_users_role', 'users', type_='check')
    op.create_check_constraint('ck_users_role', 'users', "role in ('admin', 'user')")


def downgrade() -> None:
    op.drop_constraint('ck_users_role', 'users', type_='check')
    op.create_check_constraint('ck_users_role', 'users', "role in ('super_admin', 'admin', 'user')")
    op.alter_column('users', 'tenant_id', nullable=True)
    op.create_check_constraint('ck_users_tenant_required', 'users', "role = 'super_admin' or tenant_id is not null")
    op.create_index(
        'uq_users_single_super_admin', 'users', ['role'], unique=True, postgresql_where=sa.text("role = 'super_admin'")
    )
