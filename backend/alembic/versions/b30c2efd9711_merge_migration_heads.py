"""merge migration heads

Revision ID: b30c2efd9711
Revises: a9c4e7d2b135, e87b3bca6200
Create Date: 2026-11-23 14:44:12.402573

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b30c2efd9711'
down_revision: Union[str, None] = ('a9c4e7d2b135', 'e87b3bca6200')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
