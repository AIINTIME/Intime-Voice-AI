"""sa_tenant_llm_provider_allocations: give a provider to a tenant first, then its models; the token limit lives here

Revision ID: n6e0f8b2d397
Revises: m5d9e7a1c286
Create Date: 2026-11-30

Before this, a tenant got LLM models directly. Now the Super Admin first gives the PROVIDER to the tenant, and only then its models:

  1. sa_tenant_llm_provider_allocations: one row per tenant and provider. is_enabled says the provider is given to the tenant.
     token_limit is the tenant's token total for the provider (one total, shared by the provider's models). Unique (tenant_id, provider_id).
  2. Backfill: every tenant and provider that already has a model allocation gets a provider row. It is enabled when at least one of those
     model allocations is enabled; its token_limit is the largest per-model limit it had (all 0 so far). Nobody loses access.
  3. sa_tenant_llm_allocations gets a required provider_id (filled from the model), and two foreign keys that make the dependency a fact of
     the database: (model_id, provider_id) must match a model and its OWN provider, and (tenant_id, provider_id) must exist in the provider
     allocations. A model allocation without a provider allocation can no longer be stored. The foreign key checks that the provider row EXISTS;
     whether it is switched ON is the access rule's job (app/modules/llm_registry/access.py).
  4. sa_llm_models gets unique (id, provider_id) so the first foreign key can point at it.
  5. sa_audit_log: the action check also allows llm_palloc_enabled, llm_palloc_disabled and llm_palloc_limit.

The per-model token_limit stays in sa_tenant_llm_allocations (placeholder 0) and is no longer used by the Tokens page.

BREAKING for anything outside this backend that decides whether a tenant can use a model: the provider allocation must be enabled too. And the
token limit now lives in sa_tenant_llm_provider_allocations. Tell the SaaS developer before this runs on the shared database.

Rollback: `alembic downgrade -1`. It deletes the llm_palloc_* audit rows first (the old check would reject them), drops the foreign keys, the
provider_id column, the unique constraint and the new table. The provider assignments and their limits are lost; the model allocations stay.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "n6e0f8b2d397"
down_revision: Union[str, None] = "m5d9e7a1c286"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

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
    "stt_balance_updated", "tts_balance_updated",
)
PALLOC_ACTIONS = ("llm_palloc_enabled", "llm_palloc_disabled", "llm_palloc_limit")


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    op.create_table(
        "sa_tenant_llm_provider_allocations",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("token_limit", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_llm_provider_allocations_tenant_id", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["provider_id"], ["sa_llm_providers.id"], name="fk_sa_tenant_llm_provider_allocations_provider_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("tenant_id", "provider_id", name="uq_sa_tenant_llm_provider_allocations_tenant_provider"),
        sa.CheckConstraint("token_limit >= 0", name="ck_sa_tenant_llm_provider_allocations_token_limit"),
    )
    op.create_index("idx_sa_tenant_llm_provider_allocations_tenant_id", "sa_tenant_llm_provider_allocations", ["tenant_id"])
    op.create_index("idx_sa_tenant_llm_provider_allocations_tenant_enabled", "sa_tenant_llm_provider_allocations", ["tenant_id", "is_enabled"])

    # Backfill: a provider row for every tenant and provider that already has a model allocation.
    op.execute(
        sa.text(
            "INSERT INTO sa_tenant_llm_provider_allocations (tenant_id, provider_id, is_enabled, token_limit) "
            "SELECT a.tenant_id, m.provider_id, bool_or(a.is_enabled), COALESCE(max(a.token_limit), 0) "
            "FROM sa_tenant_llm_allocations a JOIN sa_llm_models m ON m.id = a.model_id "
            "GROUP BY a.tenant_id, m.provider_id"
        )
    )

    # The model allocation learns its provider, then the database enforces the dependency.
    op.add_column("sa_tenant_llm_allocations", sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.execute(sa.text("UPDATE sa_tenant_llm_allocations a SET provider_id = m.provider_id FROM sa_llm_models m WHERE m.id = a.model_id"))
    op.alter_column("sa_tenant_llm_allocations", "provider_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.create_unique_constraint("uq_sa_llm_models_id_provider", "sa_llm_models", ["id", "provider_id"])
    op.create_foreign_key(
        "fk_sa_tenant_llm_allocations_model_provider", "sa_tenant_llm_allocations", "sa_llm_models",
        ["model_id", "provider_id"], ["id", "provider_id"], ondelete="RESTRICT",
    )
    op.create_foreign_key(
        "fk_sa_tenant_llm_allocations_tenant_provider", "sa_tenant_llm_allocations", "sa_tenant_llm_provider_allocations",
        ["tenant_id", "provider_id"], ["tenant_id", "provider_id"], ondelete="RESTRICT",
    )
    op.create_index("idx_sa_tenant_llm_allocations_tenant_provider", "sa_tenant_llm_allocations", ["tenant_id", "provider_id"])

    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(PRIOR_ACTIONS + PALLOC_ACTIONS))


def downgrade() -> None:
    # The old check rejects the llm_palloc_* actions, so those rows go first.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE 'llm\\_palloc\\_%'"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(PRIOR_ACTIONS))

    op.drop_index("idx_sa_tenant_llm_allocations_tenant_provider", table_name="sa_tenant_llm_allocations")
    op.drop_constraint("fk_sa_tenant_llm_allocations_tenant_provider", "sa_tenant_llm_allocations", type_="foreignkey")
    op.drop_constraint("fk_sa_tenant_llm_allocations_model_provider", "sa_tenant_llm_allocations", type_="foreignkey")
    op.drop_constraint("uq_sa_llm_models_id_provider", "sa_llm_models", type_="unique")
    op.drop_column("sa_tenant_llm_allocations", "provider_id")
    op.drop_table("sa_tenant_llm_provider_allocations")
