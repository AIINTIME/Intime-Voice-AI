"""merge do-not-call head (d7b3f9a2c418) and the guard-mode / Super Admin head (a79e0065aef1)

Revision ID: c7dc51b31bec
Revises: a79e0065aef1, d7b3f9a2c418
Create Date: 2026-11-30

Joins the two heads into one. It changes nothing in the database. The same file lives, byte for byte, in the Super
Admin repo (Voice-AI-Super-Admin/backend/alembic/versions) because both apps share this database and its
alembic_version table. Do not edit it here, and do not create a second merge for the same two heads.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c7dc51b31bec'
down_revision: Union[str, None] = ('a79e0065aef1', 'd7b3f9a2c418')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
