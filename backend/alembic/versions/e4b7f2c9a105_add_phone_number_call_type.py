"""add phone_numbers.call_type (inbound/outbound/both)

Revision ID: e4b7f2c9a105
Revises: d8f2a4c1e930
Create Date: 2026-09-29 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e4b7f2c9a105'
down_revision: Union[str, None] = 'd8f2a4c1e930'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'phone_numbers',
        sa.Column('call_type', sa.String(), server_default='inbound', nullable=False),
    )


def downgrade() -> None:
    op.drop_column('phone_numbers', 'call_type')
