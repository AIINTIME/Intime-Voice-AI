"""agents: per-agent caller silence timeout

Moves the "Are you still there?" reprompt threshold (app/livekit/agent_session.py::
watch_caller_silence) from a single hardcoded platform-wide value
(app/config.py::caller_silence_timeout_s, previously 10.0s) to a real per-agent setting, so it
can be tuned in the Agent Studio UI instead of requiring a code change. Seeded at 15.0s (up from
the old 10.0s default) for every existing agent — real production evidence showed the old 10s
value left little margin against real STT/LLM/TTS round-trip latency.

Revision ID: a3f5e8c1d2b4
Revises: f19c8a3d7e42
Create Date: 2026-09-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3f5e8c1d2b4'
down_revision: Union[str, None] = 'f19c8a3d7e42'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'agents',
        sa.Column('caller_silence_timeout_s', sa.Float(), server_default='15.0', nullable=False),
    )


def downgrade() -> None:
    op.drop_column('agents', 'caller_silence_timeout_s')
