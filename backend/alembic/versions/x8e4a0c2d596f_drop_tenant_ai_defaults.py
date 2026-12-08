"""drop tenant_ai_defaults: Settings > Model & AI Preferences is read only, so nothing saves a default any more

The table was created by 8121b65dfe16 and holds 0 rows on voice_ai_db_develop (db_change.md). No code reads or writes it after
this change. What a company may use is read live from the Super Admin's sa_* tables on every request; nothing is kept here.

Rollback: `alembic downgrade -1` creates the empty table again (same columns, constraints and index as 8121b65dfe16).
Any rows would be lost on upgrade: check `select count(*) from tenant_ai_defaults` is 0 before applying.

Revision ID: x8e4a0c2d596f
Revises: z0a6c2e4f718
Create Date: 2026-12-05 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "x8e4a0c2d596f"
down_revision: Union[str, None] = "z0a6c2e4f718"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("ix_tenant_ai_defaults_tenant_id", table_name="tenant_ai_defaults")
    op.drop_table("tenant_ai_defaults")


def downgrade() -> None:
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
