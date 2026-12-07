"""sa_audit_log: allow password_emailed and password_email_failed actions

Revision ID: a17e5c9d3b60
Revises: 8d3b6f1a4c27
Create Date: 2026-11-26

The Super Admin emails a new admin password through Mailtrap. The outcome is written to `sa_audit_log`
(never the password). The `action` check now also allows 'password_emailed' and 'password_email_failed'.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. The downgrade deletes the two new audit action rows first, because the old check would
reject them.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "a17e5c9d3b60"
down_revision: Union[str, None] = "8d3b6f1a4c27"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_ACTIONS = "action IN ('password_generated','password_regenerated','status_changed','page_enabled','page_disabled')"
NEW_ACTIONS = (
    "action IN ('password_generated','password_regenerated','status_changed','page_enabled','page_disabled',"
    "'password_emailed','password_email_failed')"
)


def upgrade() -> None:
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", NEW_ACTIONS)


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action IN ('password_emailed','password_email_failed')"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", OLD_ACTIONS)
