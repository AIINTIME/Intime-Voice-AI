"""add agents.spoken_style_enabled

Revision ID: d5a9c2e7b184
Revises: c3b8e5d1a742
Create Date: 2026-11-06 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd5a9c2e7b184'
down_revision: Union[str, None] = 'c3b8e5d1a742'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Server default false: every existing agent keeps its current behaviour until someone opts in.
    op.add_column('agents', sa.Column('spoken_style_enabled', sa.Boolean(), server_default='false', nullable=False))


def downgrade() -> None:
    op.drop_column('agents', 'spoken_style_enabled')
