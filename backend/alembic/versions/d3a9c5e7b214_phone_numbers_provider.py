"""add phone_numbers.provider (which carrier a bought number came from)

NULL = added manually / predates this column, which dials out through the default trunk, so every
existing row keeps behaving exactly as before.

Revision ID: d3a9c5e7b214
Revises: c2f8a5d9b163
Create Date: 2026-11-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd3a9c5e7b214'
down_revision: Union[str, None] = 'c2f8a5d9b163'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('phone_numbers', sa.Column('provider', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('phone_numbers', 'provider')
