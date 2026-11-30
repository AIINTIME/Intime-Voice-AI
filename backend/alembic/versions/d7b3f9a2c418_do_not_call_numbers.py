"""do-not-call list for the dial gateway

One new table, plus a one-off copy of every contact that is already flagged Do Not Disturb, so the list is not empty on
day one. The copy is idempotent (ON CONFLICT DO NOTHING). Nothing existing is changed or removed.

The dial gateway that reads this table is OFF by default (DIAL_GATEWAY_MODE=off), so applying this migration changes no
call behaviour by itself.

Rollback: `alembic downgrade -1` drops the table. Nothing else references it.

Revision ID: d7b3f9a2c418
Revises: c5e8a1d3f742
Create Date: 2026-11-30 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "d7b3f9a2c418"
down_revision: Union[str, None] = "c5e8a1d3f742"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_TENANT_SQL = "'5b27a0e0-f2bb-4843-b2a1-a66364e9f153'::uuid"


def upgrade() -> None:
    op.create_table(
        "do_not_call_numbers",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False, server_default=sa.text(DEFAULT_TENANT_SQL)),
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("phone_digits", sa.String(), nullable=False),
        sa.Column("phone_tail10", sa.String(), nullable=False),
        sa.Column("reason", sa.String(), server_default="manual", nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("added_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("added_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("removal_reason", sa.String(), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["added_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["removed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "phone_digits", name="uq_do_not_call_tenant_phone"),
    )
    op.create_index("ix_do_not_call_numbers_tenant_id", "do_not_call_numbers", ["tenant_id"])
    op.create_index("ix_do_not_call_tenant_tail", "do_not_call_numbers", ["tenant_id", "phone_tail10"])

    # Copy what is already flagged. Deleted contacts are included on purpose: an erased person must stay protected.
    op.execute(
        sa.text(
            r"""
            INSERT INTO do_not_call_numbers (id, tenant_id, phone_digits, phone_tail10, reason)
            SELECT gen_random_uuid(), tenant_id, d, right(d, 10), 'contact_flagged'
            FROM (
                SELECT DISTINCT tenant_id, regexp_replace(phone, '\D', '', 'g') AS d
                FROM contacts
                WHERE dnd_status = 'flagged'
            ) AS flagged
            WHERE length(d) >= 7
            ON CONFLICT (tenant_id, phone_digits) DO NOTHING
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_do_not_call_tenant_tail", table_name="do_not_call_numbers")
    op.drop_index("ix_do_not_call_numbers_tenant_id", table_name="do_not_call_numbers")
    op.drop_table("do_not_call_numbers")
