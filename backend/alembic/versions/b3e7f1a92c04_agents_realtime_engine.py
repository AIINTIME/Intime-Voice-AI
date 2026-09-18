"""add agents.realtime_engine (custom vs livekit call-orchestration engine)

Revision ID: b3e7f1a92c04
Revises: f4c8d2a9b6e1
Create Date: 2026-09-18 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b3e7f1a92c04'
down_revision: Union[str, None] = 'f4c8d2a9b6e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'agents',
        sa.Column('realtime_engine', sa.String(), nullable=False, server_default='custom'),
    )


def downgrade() -> None:
    op.drop_column('agents', 'realtime_engine')
