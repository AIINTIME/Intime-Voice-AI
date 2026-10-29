"""add agents.formality_level / assertiveness_level / verbosity_level (Delivery Style)

Revision ID: b7e3f6a1c284
Revises: a9d4e7c2b531
Create Date: 2026-10-27 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7e3f6a1c284'
down_revision: Union[str, None] = 'a9d4e7c2b531'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('agents', sa.Column('formality_level', sa.String(), server_default='medium', nullable=False))
    op.add_column('agents', sa.Column('assertiveness_level', sa.String(), server_default='medium', nullable=False))
    op.add_column('agents', sa.Column('verbosity_level', sa.String(), server_default='medium', nullable=False))


def downgrade() -> None:
    op.drop_column('agents', 'verbosity_level')
    op.drop_column('agents', 'assertiveness_level')
    op.drop_column('agents', 'formality_level')
