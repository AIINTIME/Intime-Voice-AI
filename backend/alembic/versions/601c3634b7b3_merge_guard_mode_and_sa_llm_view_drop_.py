"""merge guard-mode and sa_llm view-drop heads

Revision ID: 601c3634b7b3
Revises: b3f7c1d9a642, f7c2d9a4b618
Create Date: 2026-11-27 17:42:01.089534

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '601c3634b7b3'
down_revision: Union[str, None] = ('b3f7c1d9a642', 'f7c2d9a4b618')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
