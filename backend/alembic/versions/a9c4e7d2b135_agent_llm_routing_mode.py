"""agents.llm_routing_mode for blended model routing

Revision ID: a9c4e7d2b135
Revises: f3d7b1a9c582
Create Date: 2026-11-20 12:00:00.000000

One additive column with a default, so code that does not know about it keeps working and every existing agent stays
on "off" (one model for every turn, exactly as before).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a9c4e7d2b135'
down_revision: Union[str, None] = 'f3d7b1a9c582'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('agents', sa.Column('llm_routing_mode', sa.String(), server_default='off', nullable=False))


def downgrade() -> None:
    op.drop_column('agents', 'llm_routing_mode')
