"""add agents.tts_primary_voice_id / tts_fallback_voice_id (specific voice within a vendor)

Revision ID: f4c8d2a9b6e1
Revises: 9dc7abd37172
Create Date: 2026-09-11 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f4c8d2a9b6e1'
down_revision: Union[str, None] = '9dc7abd37172'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('agents', sa.Column('tts_primary_voice_id', sa.String(), nullable=True))
    op.add_column('agents', sa.Column('tts_fallback_voice_id', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('agents', 'tts_fallback_voice_id')
    op.drop_column('agents', 'tts_primary_voice_id')
