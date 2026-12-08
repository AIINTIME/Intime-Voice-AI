"""merge migration heads

Revision ID: ad6555d6d681
Revises: abd46ddcff74, e2a7c4f9b613
Create Date: 2026-11-25 12:19:35.582254

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'ad6555d6d681'
down_revision: Union[str, None] = ('abd46ddcff74', 'e2a7c4f9b613')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
