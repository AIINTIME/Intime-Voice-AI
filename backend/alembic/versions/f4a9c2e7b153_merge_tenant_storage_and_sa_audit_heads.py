"""merge tenant storage settings and Super Admin audit heads

Revision ID: f4a9c2e7b153
Revises: c5e8a1d3f742, c8d1f4a7e925
Create Date: 2026-11-25

Empty merge. Joins the tenant storage settings migration (dev_swapnanil) and the
Super Admin audit log migration into one head. No schema change.
"""
from typing import Sequence, Union


# revision identifiers, used by Alembic.
revision: str = 'f4a9c2e7b153'
down_revision: Union[str, None] = ('c5e8a1d3f742', 'c8d1f4a7e925')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
