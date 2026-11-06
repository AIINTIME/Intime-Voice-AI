"""merge auth_users and expressive_voice heads

Two branches both added a migration on top of c3b8e5d1a742 (auth_users and
agents_spoken_style -> agents_expressive_voice), leaving two alembic heads so
`alembic upgrade head` failed and the backend container crash-looped (502).
This empty migration joins them into a single head.

Revision ID: b8e2c4f6a173
Revises: a5e9c2d7b184, e9b3d6f2a851
Create Date: 2026-11-07 00:00:00.000000

"""
from typing import Sequence, Union


# revision identifiers, used by Alembic.
revision: str = 'b8e2c4f6a173'
down_revision: Union[str, Sequence[str], None] = ('a5e9c2d7b184', 'e9b3d6f2a851')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
