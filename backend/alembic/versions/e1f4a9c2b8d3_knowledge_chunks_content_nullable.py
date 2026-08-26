"""make knowledge_chunks.content nullable (content/embedding now live in Pinecone)

Revision ID: e1f4a9c2b8d3
Revises: d8a3f6c1e4b7
Create Date: 2026-08-26 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e1f4a9c2b8d3'
down_revision: Union[str, None] = 'd8a3f6c1e4b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column('knowledge_chunks', 'content', existing_type=sa.String(), nullable=True)


def downgrade() -> None:
    op.alter_column('knowledge_chunks', 'content', existing_type=sa.String(), nullable=False)
