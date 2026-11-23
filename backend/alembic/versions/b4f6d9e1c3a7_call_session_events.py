"""calls: add session_events timeline column

Powers the Calls tab's multi-lane Recording timeline (Audio/Agent/Delay/User/Events lanes,
matching LiveKit Cloud's own session-observability view) — see app/models/call.py's own comment
on this column for the real event shape. Nullable, no backfill: existing calls simply show no
timeline (same as having no recording), only calls placed after this ships get real data.

Revision ID: b4f6d9e1c3a7
Revises: a3f5e8c1d2b4
Create Date: 2026-10-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4f6d9e1c3a7'
down_revision: Union[str, None] = 'a3f5e8c1d2b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('calls', sa.Column('session_events', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('calls', 'session_events')
