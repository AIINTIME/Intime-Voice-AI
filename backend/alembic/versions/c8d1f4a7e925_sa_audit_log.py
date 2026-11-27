"""sa_audit_log

Revision ID: c8d1f4a7e925
Revises: ad6555d6d681
Create Date: 2026-11-25

What the Super Admin did to a tenant: generated or regenerated a password, changed a status. Never holds a password.
Owned by the Super Admin backend. No foreign keys to platform tables. Adds one new table, changes nothing else.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "c8d1f4a7e925"
down_revision: Union[str, None] = "ad6555d6d681"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sa_audit_log",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("actor_email", sa.String(length=320), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("tenant_id", sa.String(length=36), nullable=False),
        sa.Column("old_value", sa.String(length=64), nullable=True),
        sa.Column("new_value", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
        sa.CheckConstraint(
            "action IN ('password_generated','password_regenerated','status_changed')",
            name="ck_sa_audit_log_action",
        ),
    )
    op.create_index("idx_sa_audit_log_tenant_id", "sa_audit_log", ["tenant_id"])
    op.create_index("idx_sa_audit_log_created_at", "sa_audit_log", ["created_at"])


def downgrade() -> None:
    op.drop_index("idx_sa_audit_log_created_at", table_name="sa_audit_log")
    op.drop_index("idx_sa_audit_log_tenant_id", table_name="sa_audit_log")
    op.drop_table("sa_audit_log")
