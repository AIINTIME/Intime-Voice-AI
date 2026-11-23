"""Lead temperature (hot / warm / cold) on calls, a per-campaign scoring rubric, and a converted mark.

Revision ID: a1d6e3b8c459
Revises: f9c5d2a7b348
Create Date: 2026-11-03 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1d6e3b8c459'
down_revision: Union[str, None] = 'f9c5d2a7b348'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('calls', sa.Column('lead_temperature', sa.String(), nullable=True))
    op.add_column('calls', sa.Column('lead_reason', sa.String(), nullable=True))
    op.add_column('calls', sa.Column('lead_source', sa.String(), nullable=True))  # 'ai' | 'manual'
    op.add_column('calls', sa.Column('lead_scored_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('calls', sa.Column('lead_converted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('campaigns', sa.Column('lead_rubric', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('campaigns', 'lead_rubric')
    op.drop_column('calls', 'lead_converted_at')
    op.drop_column('calls', 'lead_scored_at')
    op.drop_column('calls', 'lead_source')
    op.drop_column('calls', 'lead_reason')
    op.drop_column('calls', 'lead_temperature')
