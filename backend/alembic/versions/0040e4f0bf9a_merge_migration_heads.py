"""merge migration heads

Revision ID: 0040e4f0bf9a
Revises: a5e9c2d7b184, e9b3d6f2a851
Create Date: 2026-11-07 00:40:29.795196

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0040e4f0bf9a'
down_revision: Union[str, None] = ('a5e9c2d7b184', 'e9b3d6f2a851')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
