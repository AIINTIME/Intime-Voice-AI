"""add agents.expressive_enabled / tts_style_note

Revision ID: e9b3d6f2a851
Revises: d5a9c2e7b184
Create Date: 2026-11-06 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e9b3d6f2a851'
down_revision: Union[str, None] = 'd5a9c2e7b184'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Server default false: every existing agent keeps its current voice behaviour until opted in.
    op.add_column('agents', sa.Column('expressive_enabled', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('agents', sa.Column('tts_style_note', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('agents', 'tts_style_note')
    op.drop_column('agents', 'expressive_enabled')
