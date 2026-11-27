"""sa_auth_sessions

Revision ID: b5e2a8c1d647
Revises: d4b8e1f6a307
Create Date: 2025-11-25

Super Admin login sessions (refresh token hashes). Owned by the Super Admin backend.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b5e2a8c1d647"
down_revision: Union[str, None] = "d4b8e1f6a307"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sa_auth_sessions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_email", sa.String(length=320), nullable=False),
        sa.Column("refresh_token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
        sa.Column("last_activity_at", sa.BigInteger(), nullable=False),
        sa.Column("expires_at", sa.BigInteger(), nullable=False),
        sa.Column("revoked_at", sa.BigInteger(), nullable=True),
        sa.UniqueConstraint("refresh_token_hash", name="uq_sa_auth_sessions_refresh_token_hash"),
    )
    op.create_index("idx_sa_auth_sessions_token_hash", "sa_auth_sessions", ["refresh_token_hash"])
    op.create_index("idx_sa_auth_sessions_email", "sa_auth_sessions", ["user_email"])


def downgrade() -> None:
    op.drop_index("idx_sa_auth_sessions_email", table_name="sa_auth_sessions")
    op.drop_index("idx_sa_auth_sessions_token_hash", table_name="sa_auth_sessions")
    op.drop_table("sa_auth_sessions")
