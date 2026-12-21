"""sa_tenant_data_retention: how many days each tenant's data is kept

Revision ID: i9d5f1a3e702
Revises: h8c4e0f2d691
Create Date: 2026-12-15

One row per tenant, set by the Super Admin in Manage Tenants > Tenant profile > Data retention:

  tenant_id       primary key, foreign key to tenants.id (ON DELETE RESTRICT, like every tenant table)
  retention_days  whole number, 30 to 180, in steps of 30 (30, 60, 90, 120, 150, 180), default 90
  created_at, updated_at

No row means "the default": 90 days. The tenant app must read it that way. Nothing is backfilled: a tenant gets its row the first time the
Super Admin saves a value for it. This table only stores the number. It deletes nothing. The tenant app reads it to decide how long to
keep a company's data.

The same revision lets sa_audit_log accept one new action: data_retention_changed. sa_audit_category() is changed in one place: the new
action joins the 'tenant' line, so the Audit Logs screen files it under "Tenant". The rest of the function is kept as it is in the
database now (it is read, changed and written back). The allowed action list is read from the live constraint, so no earlier action
is lost.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It drops sa_tenant_data_retention (the saved days are lost, every tenant reads 90 again), puts the
old category function back, and puts the old action check back as NOT VALID. NOT VALID is deliberate: sa_audit_log is append-only, so
audit rows already written with data_retention_changed stay, and the old rule applies to new rows only.
"""
import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "i9d5f1a3e702"
down_revision: Union[str, None] = "h8c4e0f2d691"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "sa_tenant_data_retention"
NEW_ACTIONS = ("data_retention_changed",)
# The last name on the 'tenant' line of sa_audit_category(), where the new action is added.
TENANT_LINE_END = "'password_email_failed')"
TENANT_LINE_NEW = "'password_email_failed', 'data_retention_changed')"


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def _category_function() -> str:
    return op.get_bind().execute(sa.text("SELECT pg_get_functiondef('sa_audit_category(text)'::regprocedure)")).scalar_one()


def _swap_in_category(old: str, new: str) -> None:
    definition = _category_function()
    if definition.count(old) != 1:
        raise RuntimeError("sa_audit_category() does not have the expected 'tenant' line. Not changed.")
    op.execute(sa.text(definition.replace(old, new).replace(":", "\\:")))


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("retention_days", sa.Integer(), server_default=sa.text("90"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("tenant_id", name="pk_sa_tenant_data_retention"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_data_retention_tenant_id", ondelete="RESTRICT"),
        sa.CheckConstraint("retention_days BETWEEN 30 AND 180", name="ck_sa_tenant_data_retention_days_range"),
        sa.CheckConstraint("retention_days % 30 = 0", name="ck_sa_tenant_data_retention_days_step"),
    )
    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))
    if TENANT_LINE_NEW not in _category_function():
        _swap_in_category(TENANT_LINE_END, TENANT_LINE_NEW)


def downgrade() -> None:
    if TENANT_LINE_NEW in _category_function():
        _swap_in_category(TENANT_LINE_NEW, TENANT_LINE_END)
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    # NOT VALID: the audit log cannot be edited, so old data_retention_changed rows stay. Only new rows are checked.
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))
    op.drop_table(TABLE)
