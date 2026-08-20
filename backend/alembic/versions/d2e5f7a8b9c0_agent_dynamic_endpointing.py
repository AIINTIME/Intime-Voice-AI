"""agents: dynamic endpointing fields

Revision ID: d2e5f7a8b9c0
Revises: c9f1a2b3d4e5
Create Date: 2026-08-20 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd2e5f7a8b9c0'
down_revision: Union[str, None] = 'c9f1a2b3d4e5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('agents', sa.Column('endpointing_mode', sa.String(), server_default='fixed', nullable=False))
    op.add_column('agents', sa.Column('endpointing_min_ms', sa.Integer(), server_default='500', nullable=False))
    op.add_column('agents', sa.Column('endpointing_max_ms', sa.Integer(), server_default='3000', nullable=False))
    op.add_column('agents', sa.Column('wait_for_more_input', sa.Boolean(), server_default='false', nullable=False))


def downgrade() -> None:
    op.drop_column('agents', 'wait_for_more_input')
    op.drop_column('agents', 'endpointing_max_ms')
    op.drop_column('agents', 'endpointing_min_ms')
    op.drop_column('agents', 'endpointing_mode')
