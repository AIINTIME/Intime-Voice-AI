"""sa_audit_log: allow the action telephony_cred_viewed

Revision ID: m3d9f5b1c068
Revises: l2c8e4a0f957
Create Date: 2026-12-17

The Edit credentials form of a telephony carrier now shows the saved values. The server decrypts them and sends them to the Super
Admin only when the form is opened (GET /api/telephony/providers/{id}/credentials). Every such view is written to sa_audit_log as
telephony_cred_viewed: who and which carrier, never a value.

This revision lets sa_audit_log accept that one new action. The allowed list is read from the live constraint, so no earlier action
is lost. No table is created or changed. sa_audit_category() is not changed: like the other telephony actions, the new one is filed
under "other" by both the database function and the app.

Rollback: `alembic downgrade -1`. The old action check is put back as NOT VALID. NOT VALID is deliberate: sa_audit_log is append-only,
so audit rows already written with telephony_cred_viewed stay, and the old rule applies to new rows only.
"""
import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "m3d9f5b1c068"
down_revision: Union[str, None] = "l2c8e4a0f957"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW_ACTIONS = ("telephony_cred_viewed",)


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))
