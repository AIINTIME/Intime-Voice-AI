"""sa_support_tickets

Revision ID: b6f3a9d2e758
Revises: b5e2a8c1d647
Create Date: 2025-11-25

Super Admin support tickets. Owned by the Super Admin backend; no foreign keys to platform tables.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b6f3a9d2e758"
down_revision: Union[str, None] = "b5e2a8c1d647"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sa_support_tickets",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("number", sa.Integer(), sa.Identity(), nullable=False),
        sa.Column("subject", sa.String(length=200), nullable=False),
        sa.Column("problem", sa.Text(), nullable=False),
        sa.Column("admin_id", sa.String(length=64), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("priority", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.BigInteger(), nullable=False),
        sa.Column("updated_at", sa.BigInteger(), nullable=False),
        sa.Column("resolved_at", sa.BigInteger(), nullable=True),
        sa.UniqueConstraint("number", name="uq_sa_support_tickets_number"),
        sa.CheckConstraint(
            "category IN ('bug','billing','feature-request','agent-quality','general')",
            name="ck_sa_support_tickets_category",
        ),
        sa.CheckConstraint("priority IN ('low','medium','high','urgent')", name="ck_sa_support_tickets_priority"),
        sa.CheckConstraint(
            "status IN ('open','in-progress','waiting-on-client','resolved','closed')",
            name="ck_sa_support_tickets_status",
        ),
    )
    op.create_index("idx_sa_support_tickets_status", "sa_support_tickets", ["status"])
    op.create_index("idx_sa_support_tickets_admin_id", "sa_support_tickets", ["admin_id"])
    op.create_index("idx_sa_support_tickets_created_at", "sa_support_tickets", ["created_at"])


def downgrade() -> None:
    op.drop_index("idx_sa_support_tickets_created_at", table_name="sa_support_tickets")
    op.drop_index("idx_sa_support_tickets_admin_id", table_name="sa_support_tickets")
    op.drop_index("idx_sa_support_tickets_status", table_name="sa_support_tickets")
    op.drop_table("sa_support_tickets")
