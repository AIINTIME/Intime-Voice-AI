"""merge: the knowledge base revision (a4f1c8e2b937) and the token limit revision (q9c4e6a8b730) into one head

Revision ID: r1d7f3a9c850
Revises: a4f1c8e2b937, q9c4e6a8b730
Create Date: 2026-12-01

Two revisions were made on separate branches of the same database and both widen the audit action check (ck_sa_audit_log_action):

  - a4f1c8e2b937 (knowledge base) puts a fixed list in the check: the actions up to the audit log revision plus kb_alloc_*.
  - q9c4e6a8b730 (LLM token limit) adds llm_balance_updated to whatever the check allows.

Run in that order on a fresh database, the first revision's fixed list takes the second one's action OUT again, and changing a provider's token limit
would then fail with a database error. This merge makes the check allow every action, whichever order the two ran in: it reads the actions the check
allows now and adds the ones that are missing. On a database where the check is already complete (the real one) it changes nothing.

It does not change any table or any row. Downgrade does nothing: the check stays as wide as it is, which suits both parents.
"""
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "r1d7f3a9c850"
down_revision: Union[str, Sequence[str], None] = ("a4f1c8e2b937", "q9c4e6a8b730")
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The actions the two parents add. Both must be allowed after the merge.
NEEDED_ACTIONS = ("llm_balance_updated", "kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits")


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    allowed = re.findall(r"'([a-z_]+)'", definition)
    missing = [a for a in NEEDED_ACTIONS if a not in allowed]
    if not missing:
        return
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(tuple(allowed + missing)))


def downgrade() -> None:
    # A merge has nothing of its own to undo. The check stays as wide as it is.
    pass
