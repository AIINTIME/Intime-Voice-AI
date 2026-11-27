"""sa_llm_providers.key_status: remember what the last check said about the stored key

Revision ID: c9a4e2d7f136
Revises: b3f9d1a7c852
Create Date: 2026-11-26

A revoked key still showed as "Key configured", because the row only said a key was stored. Now each provider also keeps
key_status: unchecked (new key, never checked), valid, or rejected (the provider answered 401 or 403).

  1. sa_llm_providers.key_status VARCHAR(20) NOT NULL DEFAULT 'unchecked', with a check on the three values.
     Keys that already passed a check (last_validated_at is set) become 'valid'. Every other row stays 'unchecked'.
  2. Providers whose key already passed a check get credit_available_status 'available' (the provider answered the call).
  3. sa_audit_log.action check also allows 'llm_key_rejected' and 'llm_credit_status'.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It deletes the llm_key_rejected audit rows first (the old check would reject them), then
drops the column.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "c9a4e2d7f136"
down_revision: Union[str, None] = "b3f9d1a7c852"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies. A migration must not import app code that can change later.
OLD_ACTIONS = (
    "password_generated", "password_regenerated", "status_changed", "page_enabled", "page_disabled",
    "password_emailed", "password_email_failed",
    "llm_provider_created", "llm_provider_updated", "llm_provider_enabled", "llm_provider_disabled",
    "llm_key_set", "llm_key_replaced", "llm_key_removed", "llm_key_validated",
    "llm_model_created", "llm_model_updated", "llm_model_enabled", "llm_model_disabled",
    "llm_model_deprecated", "llm_model_undeprecated",
    "llm_alloc_created", "llm_alloc_updated", "llm_alloc_enabled", "llm_alloc_disabled",
)
NEW_ACTIONS = OLD_ACTIONS + ("llm_key_rejected", "llm_credit_status")


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    op.add_column("sa_llm_providers", sa.Column("key_status", sa.String(length=20), server_default=sa.text("'unchecked'"), nullable=False))
    op.create_check_constraint("ck_sa_llm_providers_key_status", "sa_llm_providers", "key_status IN ('unchecked','valid','rejected')")
    op.execute(sa.text("UPDATE sa_llm_providers SET key_status = 'valid' WHERE encrypted_api_key IS NOT NULL AND last_validated_at IS NOT NULL"))
    # A key that passed a check got a good answer from the provider, so its credit was available at that time.
    op.execute(
        sa.text(
            "UPDATE sa_llm_providers SET credit_available_status = 'available', credit_status_checked_at = last_validated_at "
            "WHERE encrypted_api_key IS NOT NULL AND last_validated_at IS NOT NULL AND credit_available_status = 'unknown'"
        )
    )

    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(NEW_ACTIONS))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action IN ('llm_key_rejected','llm_credit_status')"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS))

    op.drop_constraint("ck_sa_llm_providers_key_status", "sa_llm_providers", type_="check")
    op.drop_column("sa_llm_providers", "key_status")
