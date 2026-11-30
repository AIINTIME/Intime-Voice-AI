"""merge guard-mode head (c8d4e2a7f315) and Super Admin head (p8b3d5f7a621)

Revision ID: a79e0065aef1
Revises: c8d4e2a7f315, p8b3d5f7a621
Create Date: 2026-11-30

Joins the two heads into one. It changes nothing in the database. The same file lives, byte for byte, in the Super
Admin repo (Voice-AI-Super-Admin/backend/alembic/versions) because both apps share this database and its
alembic_version table. Do not edit it here, and do not create a second merge for the same two heads.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a79e0065aef1'
down_revision: Union[str, None] = ('c8d4e2a7f315', 'p8b3d5f7a621')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
