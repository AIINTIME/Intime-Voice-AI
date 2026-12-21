"""users: add the test_admin role alongside admin and user

Revision ID: k1f7b3c5d924
Revises: j0e6a2b4c813
Create Date: 2026-12-16

test_admin is a restricted demo account, assigned by a separate application (not this one). This migration only widens
ck_users_role to accept it; nothing here creates or assigns the role to any user.

Safe order: the old constraint is dropped and the wider one is added NOT VALID, then validated separately, so no write
is blocked for long and no row is rewritten (every existing role already satisfies the new list).

Rollback: `alembic downgrade -1` puts the two-role constraint back. It refuses to run while any user holds
'test_admin': change those users to admin or user first.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import context, op

# revision identifiers, used by Alembic.
revision: str = "k1f7b3c5d924"
down_revision: Union[str, None] = "j0e6a2b4c813"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.execute("ALTER TABLE users ADD CONSTRAINT ck_users_role CHECK (role in ('admin', 'user', 'test_admin')) NOT VALID")
    op.execute("ALTER TABLE users VALIDATE CONSTRAINT ck_users_role")


def downgrade() -> None:
    if not context.is_offline_mode():
        bind = op.get_bind()
        count = bind.execute(sa.text("select count(*) from users where role = 'test_admin'")).scalar()
        if count:
            raise RuntimeError(f"Refusing to downgrade: {count} user(s) still have role 'test_admin'. Change them to admin or user first.")
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.create_check_constraint("ck_users_role", "users", "role in ('admin', 'user')")
