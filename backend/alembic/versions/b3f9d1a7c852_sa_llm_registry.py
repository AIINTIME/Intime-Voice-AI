"""sa_llm_registry: LLM providers with encrypted key, models, tenant allocations, access view

Revision ID: b3f9d1a7c852
Revises: a17e5c9d3b60
Create Date: 2026-11-26

What this adds (all owned by the Super Admin backend, prefix sa_):

  1. sa_llm_providers: one row per provider. The API key sits in this row as AES-256-GCM ciphertext + nonce. The row also
     holds credit_available_status (stored only, no rule reads it yet). Seeded with 5 providers, all inactive, no keys.
  2. sa_llm_models: one row per model of a provider.
  3. sa_tenant_llm_allocations: which model a tenant may use, and its token_limit. No consumption columns.
  4. View sa_llm_tenant_available_models and function sa_llm_can_use_model(tenant, model): the ONE definition of "this
     tenant can use this model now". The SaaS app reads them. The view never exposes the key columns.
  5. sa_audit_log: tenant_id becomes nullable, entity_type and entity_id are added, and the action check allows the llm_*
     actions. Existing rows stay valid.

Additive only. No SaaS table is changed. No downgrade of data is lossy except the new tables themselves.

Rollback: `alembic downgrade -1`. It deletes the llm_* audit rows and any audit row without a tenant first, because the old
constraints would reject them, then drops the view, function and tables.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "b3f9d1a7c852"
down_revision: Union[str, None] = "a17e5c9d3b60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies. A migration must not import app code that can change later.
OLD_ACTIONS = (
    "password_generated", "password_regenerated", "status_changed", "page_enabled", "page_disabled",
    "password_emailed", "password_email_failed",
)
LLM_ACTIONS = (
    "llm_provider_created", "llm_provider_updated", "llm_provider_enabled", "llm_provider_disabled",
    "llm_key_set", "llm_key_replaced", "llm_key_removed", "llm_key_validated",
    "llm_model_created", "llm_model_updated", "llm_model_enabled", "llm_model_disabled",
    "llm_model_deprecated", "llm_model_undeprecated",
    "llm_alloc_created", "llm_alloc_updated", "llm_alloc_enabled", "llm_alloc_disabled",
)


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


# Providers every install starts with. Off, no key, no models: the Super Admin switches them on.
SEED_PROVIDERS = (
    ("openai", "OpenAI", "https://api.openai.com/v1", 10),
    ("anthropic", "Anthropic", "https://api.anthropic.com", 20),
    ("google", "Google", "https://generativelanguage.googleapis.com", 30),
    ("groq", "Groq", "https://api.groq.com/openai/v1", 40),
    ("openrouter", "OpenRouter", "https://openrouter.ai/api/v1", 50),
)

VIEW_SQL = """
CREATE VIEW sa_llm_tenant_available_models AS
SELECT a.tenant_id,
       m.id AS model_id,
       p.id AS provider_id,
       p.provider_code,
       p.display_name AS provider_name,
       m.model_code,
       m.display_name,
       m.supports_reasoning,
       m.supported_reasoning_efforts,
       m.default_reasoning_effort,
       m.supports_vision,
       m.supports_tools,
       m.supports_streaming,
       m.context_window,
       m.max_output_tokens,
       a.token_limit,
       a.period_start,
       a.period_end
FROM sa_tenant_llm_allocations a
JOIN sa_llm_models m ON m.id = a.model_id
JOIN sa_llm_providers p ON p.id = m.provider_id
WHERE a.is_enabled
  AND m.is_active
  AND NOT m.is_deprecated
  AND p.is_active
  AND p.encrypted_api_key IS NOT NULL
  AND (a.period_start IS NULL OR a.period_start <= now())
  AND (a.period_end IS NULL OR now() < a.period_end)
"""

FUNCTION_SQL = """
CREATE FUNCTION sa_llm_can_use_model(p_tenant_id uuid, p_model_id uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM sa_llm_tenant_available_models WHERE tenant_id = p_tenant_id AND model_id = p_model_id
    )
$$
"""


def upgrade() -> None:
    op.create_table(
        "sa_llm_providers",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider_code", sa.String(length=50), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("api_base_url", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("credential_name", sa.String(length=100), nullable=True),
        sa.Column("encrypted_api_key", sa.LargeBinary(), nullable=True),
        sa.Column("encryption_nonce", sa.LargeBinary(), nullable=True),
        sa.Column("last_validated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("credit_available_status", sa.String(length=20), server_default=sa.text("'unknown'"), nullable=False),
        sa.Column("credit_status_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider_code", name="uq_sa_llm_providers_provider_code"),
        sa.CheckConstraint("provider_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'", name="ck_sa_llm_providers_code"),
        sa.CheckConstraint(
            "(encrypted_api_key IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_api_key IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_llm_providers_key_pair",
        ),
        sa.CheckConstraint(
            "credit_available_status IN ('available','exhausted','unknown')", name="ck_sa_llm_providers_credit_status"
        ),
    )

    op.create_table(
        "sa_llm_models",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_code", sa.String(length=150), nullable=False),
        sa.Column("display_name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("supports_reasoning", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("supported_reasoning_efforts", postgresql.JSONB(), nullable=True),
        sa.Column("default_reasoning_effort", sa.String(length=30), nullable=True),
        sa.Column("supports_vision", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("supports_tools", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("supports_streaming", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("context_window", sa.Integer(), nullable=True),
        sa.Column("max_output_tokens", sa.Integer(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("is_deprecated", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["provider_id"], ["sa_llm_providers.id"], name="fk_sa_llm_models_provider_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("provider_id", "model_code", name="uq_sa_llm_models_provider_code"),
        sa.CheckConstraint("context_window IS NULL OR context_window > 0", name="ck_sa_llm_models_context_window"),
        sa.CheckConstraint("max_output_tokens IS NULL OR max_output_tokens > 0", name="ck_sa_llm_models_max_output"),
        sa.CheckConstraint("default_reasoning_effort IS NULL OR supports_reasoning", name="ck_sa_llm_models_reasoning_effort"),
    )
    op.create_index("idx_sa_llm_models_provider_id", "sa_llm_models", ["provider_id"])
    op.create_index("idx_sa_llm_models_provider_active", "sa_llm_models", ["provider_id", "is_active"])

    op.create_table(
        "sa_tenant_llm_allocations",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("token_limit", sa.BigInteger(), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_llm_allocations_tenant_id", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["model_id"], ["sa_llm_models.id"], name="fk_sa_tenant_llm_allocations_model_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("tenant_id", "model_id", name="uq_sa_tenant_llm_allocations_tenant_model"),
        sa.CheckConstraint("token_limit >= 0", name="ck_sa_tenant_llm_allocations_token_limit"),
        sa.CheckConstraint(
            "period_start IS NULL OR period_end IS NULL OR period_end > period_start",
            name="ck_sa_tenant_llm_allocations_period",
        ),
    )
    op.create_index("idx_sa_tenant_llm_allocations_tenant_id", "sa_tenant_llm_allocations", ["tenant_id"])
    op.create_index("idx_sa_tenant_llm_allocations_tenant_enabled", "sa_tenant_llm_allocations", ["tenant_id", "is_enabled"])

    providers = sa.table(
        "sa_llm_providers",
        sa.column("provider_code", sa.String),
        sa.column("display_name", sa.String),
        sa.column("api_base_url", sa.Text),
        sa.column("sort_order", sa.Integer),
        sa.column("is_active", sa.Boolean),
    )
    op.bulk_insert(
        providers,
        [
            {"provider_code": code, "display_name": name, "api_base_url": url, "sort_order": order, "is_active": False}
            for code, name, url, order in SEED_PROVIDERS
        ],
    )

    op.execute(sa.text(VIEW_SQL))
    op.execute(sa.text(FUNCTION_SQL))

    # sa_audit_log: platform-level events have no tenant, and each row can name the record it is about.
    op.alter_column("sa_audit_log", "tenant_id", existing_type=sa.String(length=36), nullable=True)
    op.add_column("sa_audit_log", sa.Column("entity_type", sa.String(length=32), nullable=True))
    op.add_column("sa_audit_log", sa.Column("entity_id", sa.String(length=36), nullable=True))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS + LLM_ACTIONS))


def downgrade() -> None:
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_llm_can_use_model(uuid, uuid)"))
    op.execute(sa.text("DROP VIEW IF EXISTS sa_llm_tenant_available_models"))

    # The old check and the old NOT NULL would reject these rows.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE 'llm\\_%' OR tenant_id IS NULL"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS))
    op.drop_column("sa_audit_log", "entity_id")
    op.drop_column("sa_audit_log", "entity_type")
    op.alter_column("sa_audit_log", "tenant_id", existing_type=sa.String(length=36), nullable=False)

    op.drop_index("idx_sa_tenant_llm_allocations_tenant_enabled", table_name="sa_tenant_llm_allocations")
    op.drop_index("idx_sa_tenant_llm_allocations_tenant_id", table_name="sa_tenant_llm_allocations")
    op.drop_table("sa_tenant_llm_allocations")
    op.drop_index("idx_sa_llm_models_provider_active", table_name="sa_llm_models")
    op.drop_index("idx_sa_llm_models_provider_id", table_name="sa_llm_models")
    op.drop_table("sa_llm_models")
    op.drop_table("sa_llm_providers")
