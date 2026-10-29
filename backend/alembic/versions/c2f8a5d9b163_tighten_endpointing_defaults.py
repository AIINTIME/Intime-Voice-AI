"""tighten agents endpointing defaults + backfill all existing agents (platform-wide latency fix)

Real production Call.session_events showed agents paying 1-3+ seconds of avoidable silence-wait
on every turn because of the old wait_for_more_input blanket toggle and the old 700/500/3000ms
endpointing defaults. Per-turn, content-aware patience is now handled in code
(app/livekit/agent_session.py::_apply_content_aware_endpointing) instead — this migration lowers
the always-on session-level baseline for every agent (new and existing) to match.

Revision ID: c2f8a5d9b163
Revises: b7e3f6a1c284
Create Date: 2026-10-29 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c2f8a5d9b163'
down_revision: Union[str, None] = 'b7e3f6a1c284'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column('agents', 'endpointing_timeout_ms', server_default='400')
    op.alter_column('agents', 'endpointing_min_ms', server_default='400')
    op.alter_column('agents', 'endpointing_max_ms', server_default='1200')

    # Confirmed with user: apply the new, safer defaults to every existing agent immediately,
    # not just newly created ones — this is a platform-level timing/mechanism fix, not a
    # per-agent opt-in. Only touches rows still sitting on the OLD defaults, so any agent whose
    # owner already deliberately tuned these fields away from the old defaults is left alone.
    op.execute(
        "UPDATE agents SET endpointing_timeout_ms = 400 WHERE endpointing_timeout_ms = 700"
    )
    op.execute(
        "UPDATE agents SET endpointing_min_ms = 400 WHERE endpointing_min_ms = 500"
    )
    op.execute(
        "UPDATE agents SET endpointing_max_ms = 1200 WHERE endpointing_max_ms = 3000"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE agents SET endpointing_timeout_ms = 700 WHERE endpointing_timeout_ms = 400"
    )
    op.execute(
        "UPDATE agents SET endpointing_min_ms = 500 WHERE endpointing_min_ms = 400"
    )
    op.execute(
        "UPDATE agents SET endpointing_max_ms = 3000 WHERE endpointing_max_ms = 1200"
    )
    op.alter_column('agents', 'endpointing_timeout_ms', server_default='700')
    op.alter_column('agents', 'endpointing_min_ms', server_default='500')
    op.alter_column('agents', 'endpointing_max_ms', server_default='3000')
