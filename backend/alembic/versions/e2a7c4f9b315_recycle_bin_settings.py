"""recycle bin settings: per-tenant on/off switch for whether deleting an agent, a telephony number, a tool, a
knowledge base or a contact goes to the company's own recycle bin at all, or is done for good right away.

Not the same thing as the `consents` table's tools_consent/kb_consent (migration b2c8e4a1d935, app/services/retention.py):
those decide, once a company empties ITS OWN recycle bin for tools/knowledge bases, whether the platform's Super Admin
keeps a hidden copy for a possible restore. This table decides something upstream of that, and covers five kinds, not two.

One row per tenant, created lazily by the service the first time a company changes a setting (app/services/recycle_bin.py).
No row, or a NULL column, both mean "on" — every existing tenant starts with every kind on, with no backfill needed.

Rollback: `alembic downgrade -1` drops the table. Nothing else references it.

Revision ID: e2a7c4f9b315
Revises: g7b3d9e1c580
Create Date: 2026-12-15 09:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "e2a7c4f9b315"
down_revision: Union[str, None] = "g7b3d9e1c580"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "recycle_bin_settings",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("agent_enabled", sa.Boolean(), nullable=True),
        sa.Column("telephony_enabled", sa.Boolean(), nullable=True),
        sa.Column("tools_enabled", sa.Boolean(), nullable=True),
        sa.Column("kb_enabled", sa.Boolean(), nullable=True),
        sa.Column("contact_enabled", sa.Boolean(), nullable=True),
        sa.Column("agent_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("telephony_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("tools_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("kb_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("contact_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("tenant_id"),
    )


def downgrade() -> None:
    op.drop_table("recycle_bin_settings")
