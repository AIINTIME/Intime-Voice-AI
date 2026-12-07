"""H19: new agents start with guard_mode 'on'

Revision ID: c8d4e2a7f315
Revises: 601c3634b7b3
Create Date: 2026-11-28 10:00:00.000000

Changes only the column default. Existing agent rows keep the value they have now (no backfill), so no running agent
changes behaviour on deploy. Agents created after this migration start with the guard on. GUARD_ENABLED=false still
forces every agent to off.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c8d4e2a7f315'
down_revision: Union[str, None] = '601c3634b7b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column('agents', 'guard_mode', existing_type=sa.String(), existing_nullable=False, server_default='on')


def downgrade() -> None:
    op.alter_column('agents', 'guard_mode', existing_type=sa.String(), existing_nullable=False, server_default='off')
