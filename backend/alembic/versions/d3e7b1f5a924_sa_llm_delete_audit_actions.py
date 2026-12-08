"""sa_audit_log: allow the hard delete actions of the LLM registry

Revision ID: d3e7b1f5a924
Revises: c9a4e2d7f136
Create Date: 2026-11-27

The Super Admin can hard delete an LLM provider: the provider, its API key, its models and every tenant allocation of them.
Each delete is written to sa_audit_log (never the key). The `action` check now also allows 'llm_provider_deleted',
'llm_model_deleted' and 'llm_alloc_deleted'.

Additive only. No SaaS table is changed. Foreign keys are not touched: they stay RESTRICT, and the service deletes the children
first, in one transaction.

Rollback: `alembic downgrade -1`. It deletes the three new audit actions first, because the old check would reject them.
The deleted providers, models and allocations themselves are not restored: a delete cannot be undone.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "d3e7b1f5a924"
down_revision: Union[str, None] = "c9a4e2d7f136"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies. A migration must not import app code that can change later.
OLD_ACTIONS = (
    "password_generated", "password_regenerated", "status_changed", "page_enabled", "page_disabled",
    "password_emailed", "password_email_failed",
    "llm_provider_created", "llm_provider_updated", "llm_provider_enabled", "llm_provider_disabled",
    "llm_key_set", "llm_key_replaced", "llm_key_removed", "llm_key_validated", "llm_key_rejected", "llm_credit_status",
    "llm_model_created", "llm_model_updated", "llm_model_enabled", "llm_model_disabled",
    "llm_model_deprecated", "llm_model_undeprecated",
    "llm_alloc_created", "llm_alloc_updated", "llm_alloc_enabled", "llm_alloc_disabled",
)
NEW = ("llm_provider_deleted", "llm_model_deleted", "llm_alloc_deleted")


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS + NEW))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action IN ('llm_provider_deleted','llm_model_deleted','llm_alloc_deleted')"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS))
