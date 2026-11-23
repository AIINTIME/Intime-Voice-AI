"""add calls.vobiz_call_uuid (needed to hang up a call programmatically)

Revision ID: d8a3f6c1e4b7
Revises: b7d4f8e2a1c9
Create Date: 2026-08-26 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd8a3f6c1e4b7'
down_revision: Union[str, None] = 'b7d4f8e2a1c9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('calls', sa.Column('vobiz_call_uuid', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('calls', 'vobiz_call_uuid')
