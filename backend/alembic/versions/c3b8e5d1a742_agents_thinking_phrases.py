"""add agents.thinking_phrases_enabled / thinking_phrases_custom

Revision ID: c3b8e5d1a742
Revises: a1d6e3b8c459
Create Date: 2026-11-05 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c3b8e5d1a742'
down_revision: Union[str, None] = 'a1d6e3b8c459'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('agents', sa.Column('thinking_phrases_enabled', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('thinking_phrases_custom', sa.ARRAY(sa.String()), server_default='{}', nullable=False))


def downgrade() -> None:
    op.drop_column('agents', 'thinking_phrases_custom')
    op.drop_column('agents', 'thinking_phrases_enabled')
