"""contacts: add email, make client optional

Revision ID: c9f1a2b3d4e5
Revises: c1a4e9f2b6d3
Create Date: 2026-08-19 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c9f1a2b3d4e5'
down_revision: Union[str, None] = 'c1a4e9f2b6d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('contacts', sa.Column('email', sa.String(), nullable=True))
    op.alter_column('contacts', 'client', existing_type=sa.String(), nullable=True)


def downgrade() -> None:
    op.alter_column('contacts', 'client', existing_type=sa.String(), nullable=False)
    op.drop_column('contacts', 'email')
