"""sa_stt_providers, sa_tts_providers: the account balance the Super Admin types for each provider

Revision ID: m5d9e7a1c286
Revises: l4c8d6f0b175
Create Date: 2026-11-30

Each provider gets one current balance record, typed by hand in the Add and Edit form. Nothing is checked with the provider and nothing is
deducted from it: it is what the Super Admin wrote down, with the date it was last saved. Five columns on each of the two provider tables:

  balance_unit        'credits' or 'minutes'
  balance_value       how many credits or minutes (numeric(18,2), 0 or more)
  amount_paid         the money added to the account (numeric(18,2), 0 or more)
  amount_currency     'USD', 'INR', 'AED' or 'BDT'
  balance_updated_at  set by the server when one of the four above changes

All five are NULL or all five are set. The columns stay nullable because providers saved before this change have no record. The app
requires the record on the next Edit-Save of such a provider (app/modules/<kind>/setup.py), not the database.

sa_audit_log: the action check also allows stt_balance_updated and tts_balance_updated.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It deletes the two balance audit actions first (the old check would reject them), then drops the checks and
the ten columns. What was typed in them is lost.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "m5d9e7a1c286"
down_revision: Union[str, None] = "l4c8d6f0b175"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

KINDS = ("stt", "tts")

# Frozen copies. A migration must not import app code that can change later. PRIOR_ACTIONS is what the check allowed before this revision.
PRIOR_ACTIONS = (
    "password_generated", "password_regenerated", "status_changed", "page_enabled", "page_disabled",
    "password_emailed", "password_email_failed",
    "llm_provider_created", "llm_provider_updated", "llm_provider_enabled", "llm_provider_disabled",
    "llm_key_set", "llm_key_replaced", "llm_key_removed", "llm_key_validated", "llm_key_rejected", "llm_credit_status",
    "llm_provider_deleted", "llm_model_deleted", "llm_alloc_deleted",
    "llm_model_created", "llm_model_updated", "llm_model_enabled", "llm_model_disabled",
    "llm_model_deprecated", "llm_model_undeprecated",
    "llm_alloc_created", "llm_alloc_updated", "llm_alloc_enabled", "llm_alloc_disabled",
    "stt_provider_created", "stt_provider_updated", "stt_provider_enabled", "stt_provider_disabled", "stt_provider_deleted",
    "stt_cred_set", "stt_cred_replaced", "stt_cred_removed", "stt_cred_checked", "stt_credit_checked",
    "stt_model_created", "stt_model_updated", "stt_model_enabled", "stt_model_disabled",
    "stt_model_deprecated", "stt_model_undeprecated", "stt_model_deleted", "stt_model_checked", "stt_model_accepted",
    "stt_alloc_created", "stt_alloc_enabled", "stt_alloc_disabled", "stt_alloc_deleted", "stt_alloc_bulk",
    "stt_access_denied",
    "stt_version_created", "stt_version_updated", "stt_version_deleted",
    "tts_provider_created", "tts_provider_updated", "tts_provider_enabled", "tts_provider_disabled", "tts_provider_deleted",
    "tts_cred_set", "tts_cred_replaced", "tts_cred_removed", "tts_cred_checked", "tts_credit_checked",
    "tts_model_created", "tts_model_updated", "tts_model_enabled", "tts_model_disabled",
    "tts_model_deprecated", "tts_model_undeprecated", "tts_model_deleted", "tts_model_checked", "tts_model_accepted",
    "tts_alloc_created", "tts_alloc_enabled", "tts_alloc_disabled", "tts_alloc_deleted", "tts_alloc_bulk",
    "tts_access_denied",
    "tts_version_created", "tts_version_updated", "tts_version_deleted",
)
BALANCE_ACTIONS = ("stt_balance_updated", "tts_balance_updated")

ALL_FIVE_SET = "balance_unit IS NOT NULL AND balance_value IS NOT NULL AND amount_paid IS NOT NULL AND amount_currency IS NOT NULL AND balance_updated_at IS NOT NULL"
ALL_FIVE_NULL = "balance_unit IS NULL AND balance_value IS NULL AND amount_paid IS NULL AND amount_currency IS NULL AND balance_updated_at IS NULL"
CHECKS = {
    "balance_unit": "balance_unit IS NULL OR balance_unit IN ('credits','minutes')",
    "balance_value": "balance_value IS NULL OR balance_value >= 0",
    "amount_paid": "amount_paid IS NULL OR amount_paid >= 0",
    "currency": "amount_currency IS NULL OR amount_currency IN ('USD','INR','AED','BDT')",
    "balance_all_or_none": f"({ALL_FIVE_NULL}) OR ({ALL_FIVE_SET})",
}


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    for kind in KINDS:
        table = f"sa_{kind}_providers"
        op.add_column(table, sa.Column("balance_unit", sa.String(length=10), nullable=True))
        op.add_column(table, sa.Column("balance_value", sa.Numeric(18, 2), nullable=True))
        op.add_column(table, sa.Column("amount_paid", sa.Numeric(18, 2), nullable=True))
        op.add_column(table, sa.Column("amount_currency", sa.String(length=3), nullable=True))
        op.add_column(table, sa.Column("balance_updated_at", sa.DateTime(timezone=True), nullable=True))
        for name, expression in CHECKS.items():
            op.create_check_constraint(f"ck_sa_{kind}_providers_{name}", table, expression)

    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(PRIOR_ACTIONS + BALANCE_ACTIONS))


def downgrade() -> None:
    # The old check rejects the balance actions, so those rows go first.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE '%\\_balance\\_updated'"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(PRIOR_ACTIONS))
    for kind in KINDS:
        table = f"sa_{kind}_providers"
        for name in CHECKS:
            op.drop_constraint(f"ck_sa_{kind}_providers_{name}", table, type_="check")
        for column in ("balance_updated_at", "amount_currency", "amount_paid", "balance_value", "balance_unit"):
            op.drop_column(table, column)
