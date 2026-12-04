"""tenant_ai_defaults: the LLM, STT and TTS default an Admin chose (Settings > Model & AI Preferences)

One new table. No existing table or row is touched, so this is safe on a live database. What an Admin may choose is decided by
the Super Admin's allocations (sa_* tables, read only); this table only remembers the choice.

Rollback: `alembic downgrade -1` drops the table. Nothing else references it. New agents then start with no default, as before.

Revision ID: 8121b65dfe16
Revises: w7d3f9b1c485
Create Date: 2026-12-04 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "8121b65dfe16"
down_revision: Union[str, None] = "w7d3f9b1c485"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "tenant_ai_defaults",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("primary_ref", sa.String(), nullable=False),
        sa.Column("fallback_ref", sa.String(), nullable=True),
        sa.Column("updated_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.CheckConstraint("kind in ('llm', 'stt', 'tts')", name="ck_tenant_ai_defaults_kind"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "kind", name="uq_tenant_ai_defaults_tenant_kind"),
    )
    op.create_index("ix_tenant_ai_defaults_tenant_id", "tenant_ai_defaults", ["tenant_id"])


def downgrade() -> None:
    op.drop_index("ix_tenant_ai_defaults_tenant_id", table_name="tenant_ai_defaults")
    op.drop_table("tenant_ai_defaults")
