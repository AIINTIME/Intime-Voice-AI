"""merge migration heads

Revision ID: abd46ddcff74
Revises: b2b890864ec8, d4b8e1f6a307
Create Date: 2026-11-25 11:43:26.516660

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'abd46ddcff74'
down_revision: Union[str, None] = ('b2b890864ec8', 'd4b8e1f6a307')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
