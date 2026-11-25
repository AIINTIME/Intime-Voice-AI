"""per-tenant storage settings and consent (Settings > Database Setup)

Two new tables. No existing table or row is touched, so this is safe to run on a live database and safe to leave in
place if the feature is switched off (TENANT_STORAGE_ENABLED=false).

Rollback: `alembic downgrade -1` drops both tables. Nothing else references them.

Revision ID: c5e8a1d3f742
Revises: b30c2efd9711
Create Date: 2026-11-25 11:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c5e8a1d3f742"
down_revision: Union[str, None] = "b30c2efd9711"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_TENANT_SQL = "'5b27a0e0-f2bb-4843-b2a1-a66364e9f153'::uuid"


def upgrade() -> None:
    op.create_table(
        "tenant_storage_settings",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False, server_default=sa.text(DEFAULT_TENANT_SQL)),
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("mode", sa.String(), server_default="managed", nullable=False),
        sa.Column("aws_region", sa.String(), nullable=True),
        sa.Column("s3_bucket", sa.String(), nullable=True),
        sa.Column("pinecone_host", sa.String(), nullable=True),
        sa.Column("pinecone_index_name", sa.String(), nullable=True),
        sa.Column("pinecone_namespace", sa.String(), nullable=True),
        sa.Column("secrets_enc", sa.Text(), nullable=True),
        sa.Column("updated_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.CheckConstraint("mode in ('managed', 'custom')", name="ck_tenant_storage_settings_mode"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", name="uq_tenant_storage_settings_tenant"),
    )
    op.create_index("ix_tenant_storage_settings_tenant_id", "tenant_storage_settings", ["tenant_id"])

    op.create_table(
        "tenant_storage_consents",
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False, server_default=sa.text(DEFAULT_TENANT_SQL)),
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("version", sa.String(), nullable=False),
        sa.Column("wording", sa.Text(), nullable=False),
        sa.Column("ip", sa.String(), nullable=True),
        sa.Column("user_agent", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.CheckConstraint("action in ('accepted', 'withdrawn')", name="ck_tenant_storage_consents_action"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_tenant_storage_consents_tenant_id", "tenant_storage_consents", ["tenant_id"])
    op.create_index("ix_tenant_storage_consents_tenant_created", "tenant_storage_consents", ["tenant_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_tenant_storage_consents_tenant_created", table_name="tenant_storage_consents")
    op.drop_index("ix_tenant_storage_consents_tenant_id", table_name="tenant_storage_consents")
    op.drop_table("tenant_storage_consents")
    op.drop_index("ix_tenant_storage_settings_tenant_id", table_name="tenant_storage_settings")
    op.drop_table("tenant_storage_settings")
