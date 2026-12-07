"""support_tickets: CHECK constraints on category, priority and status

Until now only the API refused other words (schemas/support_ticket.py). A direct write to the database could store any text, and the
Super Admin app would then show it as it is. The database now refuses it too. The lists are the same ones the API uses:

  category  bug, billing, feature-request, agent-quality, general
  priority  low, medium, high, urgent
  status    open, in-progress, waiting-on-client, resolved, closed

The table is shared with the Super Admin app (docs/support-tickets-contract.md, rule 6). It writes only the status and priority words above.

Safe order: the revision stops, and changes nothing, when a row holds another word (the message lists them). Then each constraint is added
NOT VALID and validated, so no write is blocked for long. Before applying, check:
  select category, count(*) from support_tickets group by 1;  (same for priority and status)

Rollback: `alembic downgrade -1` drops the three constraints. No data changes in either direction.

Revision ID: y9f5b1d3e847
Revises: x8e4a0c2d596f
Create Date: 2026-12-05 12:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "y9f5b1d3e847"
down_revision: Union[str, None] = "x8e4a0c2d596f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# column -> allowed words. Keep equal to TicketCategory, TicketPriority and TicketStatus in app/schemas/support_ticket.py (a test checks it).
ALLOWED: dict[str, tuple[str, ...]] = {
    "category": ("bug", "billing", "feature-request", "agent-quality", "general"),
    "priority": ("low", "medium", "high", "urgent"),
    "status": ("open", "in-progress", "waiting-on-client", "resolved", "closed"),
}


def _name(column: str) -> str:
    return f"ck_support_tickets_{column}"


def _condition(column: str) -> str:
    return f"{column} IN ({', '.join(repr(w) for w in ALLOWED[column])})"


def upgrade() -> None:
    bind = op.get_bind()
    problems = []
    for column, words in ALLOWED.items():
        rows = bind.execute(
            sa.text(f"SELECT {column} AS v, count(*) AS n FROM support_tickets WHERE {column} NOT IN :words GROUP BY {column}").bindparams(
                sa.bindparam("words", expanding=True)
            ),
            {"words": list(words)},
        ).all()
        problems += [f"{column}={r.v!r} ({r.n} rows)" for r in rows]
    if problems:
        raise RuntimeError("support_tickets holds words the constraints refuse: " + ", ".join(problems) + ". Correct them first, then run this revision again.")

    for column in ALLOWED:
        # NOT VALID first: it is checked for new and changed rows at once, and the old rows are checked next without a long lock.
        op.execute(sa.text(f"ALTER TABLE support_tickets ADD CONSTRAINT {_name(column)} CHECK ({_condition(column)}) NOT VALID"))
        op.execute(sa.text(f"ALTER TABLE support_tickets VALIDATE CONSTRAINT {_name(column)}"))


def downgrade() -> None:
    for column in ALLOWED:
        op.drop_constraint(_name(column), "support_tickets", type_="check")
