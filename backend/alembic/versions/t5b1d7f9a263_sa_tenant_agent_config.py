"""sa_tenant_agent_config: the Agent Config limits of each tenant

Revision ID: t5b1d7f9a263
Revises: s2e8b4d6f071
Create Date: 2026-12-03

One row per tenant, set by the Super Admin in Studio Controls > Agent Config:

  tenant_id               primary key, foreign key to tenants.id (ON DELETE RESTRICT)
  max_agents              whole number, 1 to 100, default 10 (most agents the tenant's admin can create)
  max_versions_per_agent  whole number, 1 to 50, default 5 (most versions one agent can have)
  created_at, updated_at

No row means "the defaults". The tenant app must read it that way.

The same revision lets sa_audit_log accept one new action: agent_alloc_limits. It contains "_alloc_", so sa_audit_category() already
files it under "allocation" (Agent Config). The function is not changed. The allowed list is read from the live constraint (the same
way revision s2e8b4d6f071 does it), so no earlier action is lost.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It drops sa_tenant_agent_config (the limits are lost) and puts the old action check back as NOT VALID.
NOT VALID is deliberate: sa_audit_log is append-only, so audit rows already written with agent_alloc_limits stay, and the old rule
applies to new rows only.
"""
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "t5b1d7f9a263"
down_revision: Union[str, None] = "s2e8b4d6f071"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NEW_ACTIONS = ("agent_alloc_limits",)


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    op.create_table(
        "sa_tenant_agent_config",
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("max_agents", sa.Integer(), server_default=sa.text("10"), nullable=False),
        sa.Column("max_versions_per_agent", sa.Integer(), server_default=sa.text("5"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("tenant_id", name="pk_sa_tenant_agent_config"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_agent_config_tenant_id", ondelete="RESTRICT"),
        sa.CheckConstraint("max_agents BETWEEN 1 AND 100", name="ck_sa_tenant_agent_config_max_agents"),
        sa.CheckConstraint("max_versions_per_agent BETWEEN 1 AND 50", name="ck_sa_tenant_agent_config_max_versions_per_agent"),
    )
    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    # NOT VALID: the audit log cannot be edited, so old agent_alloc_limits rows stay. Only new rows are checked.
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(allowed)}) NOT VALID"))
    op.drop_table("sa_tenant_agent_config")
