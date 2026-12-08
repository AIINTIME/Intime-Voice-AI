"""sa_tts_registry: TTS providers, provider versions, models, and which tenant may use which model

Revision ID: k3b7c5e9a064
Revises: j2a6b4d8f953
Create Date: 2026-11-29

TTS (text to speech) has the same shape as STT, built in its final form in one step:

  Provider (name, one API key)  >  Provider version (name, code)  >  Models

  1. sa_tts_providers: one row per provider. The API key sits in the row as AES-256-GCM ciphertext + nonce. A provider is identified by
     its name (unique, case ignored). There is no provider code. Seeded with 9 providers, all off, no key.
  2. sa_tts_provider_versions: one row per version. version_code is the id used when a model is called. It is unique across ALL providers
     (TTS only: an STT version may use the same code). A version has no on/off switch.
  3. sa_tts_models: one row per model, under exactly one version. A model name is unique inside its provider.
  4. sa_tenant_tts_allocations: which tenant may use which model. Permission only: no limits, dates or usage.
  5. sa_audit_log: the action check also allows the tts_* actions.

The table shapes match the STT tables on purpose, so anything that reads the STT tables can read these with only the table names changed.
The columns that the app does not use (key_status, credit_*, model_status, api_base_url, supports_* and so on) are kept for that reason.
Whether a tenant can use a model now is one rule in backend code (app/modules/tts/access.py): allocation on AND model on AND model not
deprecated AND provider on AND provider has a key. Anything outside this backend that reads sa_tenant_tts_allocations must apply it too.

Additive only. No SaaS table is changed. The tenants foreign key is RESTRICT.

Rollback: `alembic downgrade -1`. It deletes the tts_* audit rows first (the old check would reject them), then drops the four tables.
Everything stored in those tables is lost.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "k3b7c5e9a064"
down_revision: Union[str, None] = "j2a6b4d8f953"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copies. A migration must not import app code that can change later.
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
)
TTS_ACTIONS = (
    "tts_provider_created", "tts_provider_updated", "tts_provider_enabled", "tts_provider_disabled", "tts_provider_deleted",
    "tts_cred_set", "tts_cred_replaced", "tts_cred_removed", "tts_cred_checked", "tts_credit_checked",
    "tts_model_created", "tts_model_updated", "tts_model_enabled", "tts_model_disabled",
    "tts_model_deprecated", "tts_model_undeprecated", "tts_model_deleted", "tts_model_checked", "tts_model_accepted",
    "tts_alloc_created", "tts_alloc_enabled", "tts_alloc_disabled", "tts_alloc_deleted", "tts_alloc_bulk",
    "tts_access_denied",
    "tts_version_created", "tts_version_updated", "tts_version_deleted",
)

# Providers every install starts with. Off, no key, no models: the Super Admin switches them on.
SEED_PROVIDERS = (
    ("OpenAI", 10), ("Google", 20), ("Deepgram", 30), ("Cartesia", 40), ("ElevenLabs", 50),
    ("Inworld", 60), ("Smallest AI", 70), ("Soniox", 80), ("Sarvam", 90),
)


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    op.create_table(
        "sa_tts_providers",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("auth_type", sa.String(length=40), server_default=sa.text("'api_key'"), nullable=False),
        sa.Column("credential_name", sa.String(length=100), nullable=True),
        sa.Column("encrypted_credentials", sa.LargeBinary(), nullable=True),
        sa.Column("encryption_nonce", sa.LargeBinary(), nullable=True),
        sa.Column("key_status", sa.String(length=20), server_default=sa.text("'unchecked'"), nullable=False),
        sa.Column("last_validated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("credit_status", sa.String(length=20), server_default=sa.text("'unknown'"), nullable=False),
        sa.Column("credit_check_method", sa.String(length=20), nullable=True),
        sa.Column("credit_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "auth_type IN ('api_key','service_account','application_default_credentials')", name="ck_sa_tts_providers_auth_type"
        ),
        sa.CheckConstraint(
            "(encrypted_credentials IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_credentials IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_tts_providers_cred_pair",
        ),
        sa.CheckConstraint(
            "auth_type <> 'application_default_credentials' OR encrypted_credentials IS NULL", name="ck_sa_tts_providers_adc_no_secret"
        ),
        sa.CheckConstraint("key_status IN ('unchecked','valid','rejected','unverified')", name="ck_sa_tts_providers_key_status"),
        sa.CheckConstraint("credit_status IN ('unknown','available','exhausted','restricted')", name="ck_sa_tts_providers_credit_status"),
        sa.CheckConstraint(
            "credit_check_method IS NULL OR credit_check_method IN "
            "('balance_api','subscription_api','inference_test','provider_error','unsupported')",
            name="ck_sa_tts_providers_credit_method",
        ),
    )
    op.execute(sa.text("CREATE UNIQUE INDEX uq_sa_tts_providers_name ON sa_tts_providers (lower(display_name))"))

    op.create_table(
        "sa_tts_provider_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version_code", sa.String(length=50), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["provider_id"], ["sa_tts_providers.id"], name="fk_sa_tts_provider_versions_provider_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("version_code", name="uq_sa_tts_provider_versions_code"),
        sa.CheckConstraint("version_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'", name="ck_sa_tts_provider_versions_code"),
        sa.CheckConstraint("btrim(display_name) <> ''", name="ck_sa_tts_provider_versions_name"),
    )
    op.execute(sa.text("CREATE UNIQUE INDEX uq_sa_tts_provider_versions_name ON sa_tts_provider_versions (provider_id, lower(display_name))"))
    op.create_index("idx_sa_tts_provider_versions_provider_id", "sa_tts_provider_versions", ["provider_id"])

    op.create_table(
        "sa_tts_models",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_code", sa.String(length=150), nullable=False),
        sa.Column("display_name", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("api_base_url", sa.Text(), nullable=True),
        sa.Column("streaming_endpoint", sa.Text(), nullable=True),
        sa.Column("api_version", sa.String(length=50), nullable=True),
        sa.Column("transport_protocol", sa.String(length=20), server_default=sa.text("'http'"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("is_deprecated", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("supports_streaming", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("supports_batch", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("supports_multilingual", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("supported_languages", postgresql.JSONB(), nullable=True),
        sa.Column("provider_config", postgresql.JSONB(), nullable=True),
        sa.Column("model_status", sa.String(length=20), server_default=sa.text("'unchecked'"), nullable=False),
        sa.Column("model_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("unverified_accepted", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["provider_id"], ["sa_tts_providers.id"], name="fk_sa_tts_models_provider_id", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["version_id"], ["sa_tts_provider_versions.id"], name="fk_sa_tts_models_version_id", ondelete="RESTRICT"),
        sa.CheckConstraint("transport_protocol IN ('http','websocket','grpc')", name="ck_sa_tts_models_transport"),
        sa.CheckConstraint(
            "model_status IN ('unchecked','valid','invalid','access_denied','unverified')", name="ck_sa_tts_models_status"
        ),
    )
    # One model code per provider and API version. A missing version counts as ''.
    op.execute(
        sa.text(
            "CREATE UNIQUE INDEX uq_sa_tts_models_provider_code_version "
            "ON sa_tts_models (provider_id, model_code, COALESCE(api_version, ''))"
        )
    )
    op.create_index("idx_sa_tts_models_provider_id", "sa_tts_models", ["provider_id"])
    op.create_index("idx_sa_tts_models_version_id", "sa_tts_models", ["version_id"])
    op.create_index("idx_sa_tts_models_provider_active", "sa_tts_models", ["provider_id", "is_active"])

    op.create_table(
        "sa_tenant_tts_allocations",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("model_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_sa_tenant_tts_allocations_tenant_id", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["model_id"], ["sa_tts_models.id"], name="fk_sa_tenant_tts_allocations_model_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("tenant_id", "model_id", name="uq_sa_tenant_tts_allocations_tenant_model"),
    )
    op.create_index("idx_sa_tenant_tts_allocations_tenant_id", "sa_tenant_tts_allocations", ["tenant_id"])
    op.create_index("idx_sa_tenant_tts_allocations_tenant_enabled", "sa_tenant_tts_allocations", ["tenant_id", "is_enabled"])
    op.create_index("idx_sa_tenant_tts_allocations_model_id", "sa_tenant_tts_allocations", ["model_id"])

    # Seed. A provider that is already there (same name, any case) is left exactly as it is.
    for name, order in SEED_PROVIDERS:
        op.execute(
            sa.text(
                "INSERT INTO sa_tts_providers (display_name, sort_order, is_active) "
                "SELECT CAST(:name AS varchar), :sort, false "
                "WHERE NOT EXISTS (SELECT 1 FROM sa_tts_providers WHERE lower(display_name) = lower(:name))"
            ).bindparams(name=name, sort=order)
        )

    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS + TTS_ACTIONS))


def downgrade() -> None:
    # The old check rejects tts_* actions, so those rows go first.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE 'tts\\_%'"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS))
    op.drop_table("sa_tenant_tts_allocations")
    op.drop_table("sa_tts_models")
    op.drop_table("sa_tts_provider_versions")
    op.drop_table("sa_tts_providers")
