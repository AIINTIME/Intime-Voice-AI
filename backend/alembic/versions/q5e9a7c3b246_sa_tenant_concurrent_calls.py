"""sa_tenant_concurrent_calls: how many concurrent calls each tenant may run on each telephony carrier

Revision ID: q5e9a7c3b246
Revises: p4d8f6b2a135
Create Date: 2026-12-17

One row per tenant and carrier, set by the Super Admin in Tenant Telephony:

  id                     uuid primary key
  tenant_id              foreign key to tenants.id (ON DELETE RESTRICT, like every tenant table)
  telephony_provider_id  foreign key to sa_telephony_providers.id (ON DELETE CASCADE: if a carrier row is deleted, the amounts
                         given on it go with it, they mean nothing without it)
  concurrent_calls       whole number, 0 or more. 0 means the tenant may run no calls on that carrier
  created_at, updated_at

One row per pair (unique). No row means 0: nothing has been given yet. Nothing is backfilled.

The carrier's total is sa_telephony_providers.concurrent_calls. The amounts given to all tenants on a carrier must never add up to
more than that total. A database check cannot see other rows, so the app enforces it: the save locks the carrier's row, adds up the
other tenants and refuses a number that does not fit. Lowering the carrier's total below what tenants already hold is refused too.

The same revision lets sa_audit_log accept one new action: telephony_alloc_changed. sa_audit_category() is not changed: the name has
"_alloc_" in it, so both the database function and the app file it under "allocation". The allowed action list is read from the live
constraint, so no earlier action is lost.

Additive only. No SaaS table is changed. The tenant app must read this table to hold calls to each tenant's limit.

Rollback: `alembic downgrade -1`. It drops the table (the given amounts are lost) and puts the old action check back as NOT VALID.
NOT VALID is deliberate: sa_audit_log is append-only, so audit rows already written with telephony_alloc_changed stay, and the old
rule applies to new rows only.
"""
import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "q5e9a7c3b246"
down_revision: Union[str, None] = "p4d8f6b2a135"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "sa_tenant_concurrent_calls"
NEW_ACTIONS = ("telephony_alloc_changed",)


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("telephony_provider_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("concurrent_calls", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_sa_tenant_concurrent_calls"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_concurrent_calls_tenant_id", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["telephony_provider_id"], ["sa_telephony_providers.id"], name="fk_sa_tenant_concurrent_calls_provider_id", ondelete="CASCADE"
        ),
        sa.UniqueConstraint("tenant_id", "telephony_provider_id", name="uq_sa_tenant_concurrent_calls_tenant_provider"),
        sa.CheckConstraint("concurrent_calls >= 0", name="ck_sa_tenant_concurrent_calls_calls"),
    )
    op.create_index("ix_sa_tenant_concurrent_calls_provider_id", TABLE, ["telephony_provider_id"])

    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))
    op.drop_table(TABLE)
