"""sa_auth_sessions: remember the browser and IP address of each sign-in

Revision ID: s3f9b5d7c041
Revises: q9c4e6a8b732
Create Date: 2026-12-02

Two new nullable columns, so the Profile screen can show real devices in Active Sessions:
  user_agent  the browser string the sign-in came from (cut to 300 characters)
  ip_address  the address it came from (IPv4 or IPv6, up to 45 characters)
Sessions that already exist keep NULL in both and show as "Unknown device".

Rollback: `alembic downgrade -1` drops the two columns.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "s3f9b5d7c041"
down_revision: Union[str, None] = "q9c4e6a8b732"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("sa_auth_sessions", sa.Column("user_agent", sa.String(300), nullable=True))
    op.add_column("sa_auth_sessions", sa.Column("ip_address", sa.String(45), nullable=True))


def downgrade() -> None:
    op.drop_column("sa_auth_sessions", "ip_address")
    op.drop_column("sa_auth_sessions", "user_agent")
