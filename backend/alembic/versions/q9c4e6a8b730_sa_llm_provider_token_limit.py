"""sa_llm_providers.token_limit: one token limit for each LLM provider, set in Settings, shared by all the provider's models

Revision ID: q9c4e6a8b730
Revises: p8b3d5f7a621
Create Date: 2026-12-01

The Super Admin sets ONE token limit on an LLM provider (Settings > LLMs). All the provider's models share it, and all tenants together
cannot be given more than it: the app enforces that, strictly, when it saves a tenant's total on the Tokens page (the same pool rule STT and
TTS already have with their balance). The tenant's own total stays in sa_tenant_llm_provider_allocations.token_limit.

  1. sa_llm_providers.token_limit: bigint, NULL allowed. NULL means no limit is set yet, and then no tenant can be given tokens from the
     provider. A check keeps it at 0 or more. Existing providers stay NULL.
  2. sa_audit_log: the action check also allows llm_balance_updated (a change of the provider's limit). It is named like stt_balance_updated, so the
     audit area function already files it under "tokens". The check is not replaced by a fixed list: the revision reads the actions the check
     allows NOW (in the database) and adds its one action to them. Other revisions on the same database add actions to the same check (the
     knowledge base revision a4f1c8e2b937 adds kb_alloc_*), and rows with those actions may already exist, so a fixed list would be refused.

Additive. No SaaS table is changed.

Rollback: `alembic downgrade -1`. The audit table refuses DELETE (revision p8b3d5f7a621), and the old action check would reject the new action, so the
downgrade switches the table's user triggers off for the one delete of llm_balance_updated rows and switches them on again. Only the table owner can do
that. Then it takes the one action out of the action check (all the others stay) and drops the column. The limits typed in Settings are lost. The
audit chain then shows a gap where those rows were (Verify reports it).
"""
import re
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "q9c4e6a8b730"
down_revision: Union[str, None] = "p8b3d5f7a621"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copy. A migration must not import app code that can change later. PRIOR_ACTIONS is what the check allowed before this revision.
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
    "stt_balance_updated", "tts_balance_updated",
    "llm_palloc_enabled", "llm_palloc_disabled", "llm_palloc_limit",
) + tuple(f"{kind}_palloc_{what}" for kind in ("stt", "tts") for what in ("enabled", "disabled", "limit", "unit")) + ("change_refused", "audit_exported")
POOL_ACTIONS = ("llm_balance_updated",)


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_now() -> list[str]:
    """The actions the audit check allows in the database right now, in their order. Read from the database, not from a list in this file,
    because other revisions add actions to the same check."""
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def _replace_action_check(names: list[str]) -> None:
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(tuple(names)))


def upgrade() -> None:
    op.add_column("sa_llm_providers", sa.Column("token_limit", sa.BigInteger(), nullable=True))
    op.create_check_constraint("ck_sa_llm_providers_token_limit", "sa_llm_providers", "token_limit IS NULL OR token_limit >= 0")
    allowed = _allowed_now()
    _replace_action_check(allowed + [a for a in POOL_ACTIONS if a not in allowed])


def downgrade() -> None:
    # The audit table is append-only. The owner switches its user triggers off for this one delete, then on again.
    op.execute(sa.text("ALTER TABLE sa_audit_log DISABLE TRIGGER USER"))
    try:
        op.execute(sa.text("DELETE FROM sa_audit_log WHERE " + _in(POOL_ACTIONS)))
    finally:
        op.execute(sa.text("ALTER TABLE sa_audit_log ENABLE TRIGGER USER"))
    _replace_action_check([a for a in _allowed_now() if a not in POOL_ACTIONS])
    op.drop_constraint("ck_sa_llm_providers_token_limit", "sa_llm_providers", type_="check")
    op.drop_column("sa_llm_providers", "token_limit")
