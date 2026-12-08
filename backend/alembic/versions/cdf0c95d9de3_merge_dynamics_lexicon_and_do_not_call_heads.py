"""merge dynamics-lexicon head (d9e5f3b8a426) and the do-not-call / Super Admin head (c7dc51b31bec)

Revision ID: cdf0c95d9de3
Revises: c7dc51b31bec, d9e5f3b8a426
Create Date: 2026-11-30

Joins the two heads into one. It changes nothing in the database. The same file lives, byte for byte, in the Super
Admin repo (Voice-AI-Super-Admin/backend/alembic/versions) because both apps share this database and its
alembic_version table. Do not edit it here, and do not create a second merge for the same two heads.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'cdf0c95d9de3'
down_revision: Union[str, None] = ('c7dc51b31bec', 'd9e5f3b8a426')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
