"""calls: partial index for the data retention job

Revision ID: k5a9c1e3b748
Revises: k1f7b3c5d924
Create Date: 2026-12-16

The data retention job (app/services/call_retention.py) runs every hour and looks for calls that are past their company's retention
days AND still hold real data: a transcript, `extracted_data`, `evaluation_result`, `session_events` or `lead_reason` not yet replaced by
the text `deleted_under<days>days_rule`, or a recording in OUR bucket (`recording_storage = 'platform'`) whose `recording_url` is not yet
replaced by the same text.

Without an index the job reads every call ever made on each run. This adds one small partial index, `ix_calls_retention_pending`, on
`calls (started_at)` that holds only the calls still waiting to be cleaned. A call drops out of it as soon as the job has cleaned it, so
the index stays small however large `calls` grows, and each run reads only the pending calls.

No table, column or data is added or changed. The WHERE text is the same text as `PENDING_SQL` in app/services/call_retention.py (a
unit test checks they are equal): PostgreSQL only uses a partial index when the query repeats its predicate.

Online note: CREATE INDEX (without CONCURRENTLY) blocks writes to `calls` while it builds. At today's size (about 8,000 rows) that is
milliseconds. On a much larger table, build it CONCURRENTLY by hand first and then run this migration (IF NOT EXISTS skips it).

Rollback: `alembic downgrade -1` drops the index. The job still works, only slower.
"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "k5a9c1e3b748"
down_revision: Union[str, None] = "k1f7b3c5d924"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX = "ix_calls_retention_pending"
def _json_pending(name: str) -> str:
    return f"({name} IS NOT NULL AND CAST({name} AS text) <> 'null' AND substr(CAST({name} AS text), 1, 14) <> '\"deleted_under')"


# Must stay the same text as PENDING_SQL in app/services/call_retention.py (a unit test compares them).
PENDING_SQL = "(" + " OR ".join(
    [
        _json_pending("transcript"),
        "(recording_storage = 'platform' AND recording_url IS NOT NULL AND recording_url <> '' AND substr(recording_url, 1, 13) <> 'deleted_under')",
        _json_pending("extracted_data"),
        _json_pending("evaluation_result"),
        _json_pending("session_events"),
        "(lead_reason IS NOT NULL AND lead_reason <> '' AND substr(lead_reason, 1, 13) <> 'deleted_under')",
    ]
) + ")"


def upgrade() -> None:
    op.execute(f"CREATE INDEX IF NOT EXISTS {INDEX} ON calls (started_at) WHERE {PENDING_SQL}")


def downgrade() -> None:
    op.execute(f"DROP INDEX IF EXISTS {INDEX}")
