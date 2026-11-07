"""users.subscribed (dashboard access switch)

Revision ID: d4b8e2a6c915
Revises: c3a9f1d7b246
Create Date: 2026-11-07 22:10:00.000000

An on/off switch per account, set by a super admin. Super admins always have the dashboard; Admin and User accounts only
get it once this is on (until then the site shows them "View Profile" instead of "Get Started"). Off for everyone by default.
Additive and backward compatible: code that doesn't know about the column keeps working (the default covers inserts).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4b8e2a6c915'
down_revision: Union[str, None] = 'c3a9f1d7b246'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('subscribed', sa.Boolean(), server_default=sa.text('false'), nullable=False))


def downgrade() -> None:
    op.drop_column('users', 'subscribed')
