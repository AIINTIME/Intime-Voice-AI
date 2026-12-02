"""sa_kb_details: the Knowledge Base access and upload limits of each tenant

Revision ID: a4f1c8e2b937
Revises: cdf0c95d9de3
Create Date: 2026-12-01

One row per tenant, set by the Super Admin in Agent Config > Knowledge Base:

  tenant_id            primary key, foreign key to tenants.id (ON DELETE RESTRICT)
  max_file_size_mb     whole MB, 5 to 25, default 20
  max_number_of_files  whole number, 5 to 15, default 10
  status               'enabled' or 'disabled', default 'disabled'
  created_at, updated_at

No row means "disabled, with the defaults". The tenant app must read it that way.

The same revision lets sa_audit_log accept three new actions: kb_alloc_enabled, kb_alloc_disabled, kb_alloc_limits. All three contain
"_alloc_", so sa_audit_category() already files them under "allocation" (Agent Config). The function is not changed.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It drops sa_kb_details (the limits are lost) and puts the old action check back as NOT VALID.
NOT VALID is deliberate: sa_audit_log is append-only, so audit rows already written with the kb_alloc_* actions stay, and the old rule
applies to new rows only.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "a4f1c8e2b937"
down_revision: Union[str, None] = "cdf0c95d9de3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies. A migration must not import app code that can change later. OLD_ACTIONS is what the check allows today
# (the list of revision p8b3d5f7a621, plus its two audit actions).
OLD_ACTIONS = (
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
) + tuple(f"{kind}_palloc_{what}" for kind in ("stt", "tts") for what in ("enabled", "disabled", "limit", "unit")) + (
    "change_refused", "audit_exported",
)
NEW_ACTIONS = ("kb_alloc_enabled", "kb_alloc_disabled", "kb_alloc_limits")


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    op.create_table(
        "sa_kb_details",
        sa.Column("tenant_id", sa.UUID(), nullable=False),
        sa.Column("max_file_size_mb", sa.Integer(), server_default=sa.text("20"), nullable=False),
        sa.Column("max_number_of_files", sa.Integer(), server_default=sa.text("10"), nullable=False),
        sa.Column("status", sa.String(), server_default=sa.text("'disabled'"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("tenant_id", name="pk_sa_kb_details"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_kb_details_tenant_id", ondelete="RESTRICT"),
        sa.CheckConstraint("max_file_size_mb BETWEEN 5 AND 25", name="ck_sa_kb_details_max_file_size_mb"),
        sa.CheckConstraint("max_number_of_files BETWEEN 5 AND 15", name="ck_sa_kb_details_max_number_of_files"),
        sa.CheckConstraint("status IN ('enabled','disabled')", name="ck_sa_kb_details_status"),
    )
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS + NEW_ACTIONS))


def downgrade() -> None:
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    # NOT VALID: the audit log cannot be edited, so old kb_alloc_* rows stay. Only new rows are checked.
    op.execute(sa.text(f"ALTER TABLE sa_audit_log ADD CONSTRAINT ck_sa_audit_log_action CHECK ({_in(OLD_ACTIONS)}) NOT VALID"))
    op.drop_table("sa_kb_details")
