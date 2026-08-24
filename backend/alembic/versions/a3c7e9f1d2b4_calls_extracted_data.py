"""calls: add extracted_data (Post-Call Analysis results)

Revision ID: a3c7e9f1d2b4
Revises: f1b8d3c9a742
Create Date: 2026-08-25 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3c7e9f1d2b4'
down_revision: Union[str, None] = 'f1b8d3c9a742'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('calls', sa.Column('extracted_data', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('calls', 'extracted_data')
