"""Add exact structured Knowledge Base records.

Revision ID: u9c3e7a1b462
Revises: t8b2d0f6a579

Only new uploads made with KB_STRUCTURED_ENABLED use this table. Existing files and
vectors are untouched. Downgrade removes only these new lookup rows; uploaded
structured files then need reindexing if the feature is re-enabled.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision: str = "u9c3e7a1b462"
down_revision: Union[str, None] = "t8b2d0f6a579"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "kb_structured_records",
        sa.Column("id", sa.String(length=100), primary_key=True),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("tenants.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("knowledge_documents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("collection_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("knowledge_bases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("values", postgresql.JSONB(), nullable=False),
        sa.Column("parent_values", postgresql.JSONB(), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("source", sa.String(), nullable=False),
        sa.Column("path", sa.String(), nullable=False),
        sa.Column("sheet", sa.String(), nullable=True),
        sa.Column("row_number", sa.Integer(), nullable=True),
    )
    op.create_index("ix_kb_structured_records_tenant_id", "kb_structured_records", ["tenant_id"])
    op.create_index("ix_kb_structured_records_document_id", "kb_structured_records", ["document_id"])
    op.create_index("ix_kb_structured_tenant_collection", "kb_structured_records", ["tenant_id", "collection_id"])
    op.create_index("ix_kb_structured_values_gin", "kb_structured_records", ["values"], postgresql_using="gin", postgresql_ops={"values": "jsonb_path_ops"})


def downgrade() -> None:
    op.drop_table("kb_structured_records")
