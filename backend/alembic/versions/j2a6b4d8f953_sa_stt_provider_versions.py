"""sa_stt_provider_versions: Provider > Version > Models, and the provider code is dropped

Revision ID: j2a6b4d8f953
Revises: i1f5a3c7e842
Create Date: 2026-11-29

What this does (all owned by the Super Admin backend, prefix sa_):

  1. Creates sa_stt_provider_versions: one row per provider version (for OpenAI: GPT-4o Transcribe, GPT Transcribe ...).
     version_code is the id used when a model is called. It is unique across ALL providers. display_name is unique inside its provider.
  2. Adds sa_stt_models.version_id (required): every model sits under exactly one version.
  3. Backfill: every provider that already has models gets ONE version, named "no version provided", with the code
     "<provider_code>-default" (for example "openai-default"), and its models move under it. Nothing is deleted.
  4. Drops sa_stt_providers.provider_code with its unique constraint and its format check. A provider is now identified by its id,
     and its name is unique (case ignored) through the index uq_sa_stt_providers_name.
  5. sa_audit_log: the action check also allows stt_version_created, stt_version_updated and stt_version_deleted.

The access rule does not change (app/modules/stt/access.py): a version has no on/off switch of its own.

BREAKING for anything outside this backend that reads sa_stt_providers.provider_code (the SaaS platform may). Tell its developer before this
runs on the shared database. Nothing here touches a SaaS table.

Rollback: `alembic downgrade -1`. It puts provider_code back (the nine seeded providers get their original codes, any other provider a code
made from its name), then removes version_id and the versions table. The version names and codes are lost; the models stay.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "j2a6b4d8f953"
down_revision: Union[str, None] = "i1f5a3c7e842"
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
)
STT_ACTIONS = (
    "stt_provider_created", "stt_provider_updated", "stt_provider_enabled", "stt_provider_disabled", "stt_provider_deleted",
    "stt_cred_set", "stt_cred_replaced", "stt_cred_removed", "stt_cred_checked", "stt_credit_checked",
    "stt_model_created", "stt_model_updated", "stt_model_enabled", "stt_model_disabled",
    "stt_model_deprecated", "stt_model_undeprecated", "stt_model_deleted", "stt_model_checked", "stt_model_accepted",
    "stt_alloc_created", "stt_alloc_enabled", "stt_alloc_disabled", "stt_alloc_deleted", "stt_alloc_bulk",
    "stt_access_denied",
)
VERSION_ACTIONS = ("stt_version_created", "stt_version_updated", "stt_version_deleted")

# The nine providers every install was seeded with, so a downgrade can give them their original codes back.
SEEDED = (
    ("OpenAI", "openai"), ("Google", "google"), ("Deepgram", "deepgram"), ("Cartesia", "cartesia"), ("ElevenLabs", "elevenlabs"),
    ("Inworld", "inworld"), ("Smallest AI", "smallest_ai"), ("Soniox", "soniox"), ("Sarvam", "sarvam"),
)

CODE_CHECK = "version_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'"


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    op.create_table(
        "sa_stt_provider_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version_code", sa.String(length=50), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["provider_id"], ["sa_stt_providers.id"], name="fk_sa_stt_provider_versions_provider_id", ondelete="RESTRICT"),
        sa.UniqueConstraint("version_code", name="uq_sa_stt_provider_versions_code"),
        sa.CheckConstraint(CODE_CHECK, name="ck_sa_stt_provider_versions_code"),
        sa.CheckConstraint("btrim(display_name) <> ''", name="ck_sa_stt_provider_versions_name"),
    )
    op.execute(sa.text("CREATE UNIQUE INDEX uq_sa_stt_provider_versions_name ON sa_stt_provider_versions (provider_id, lower(display_name))"))
    op.create_index("idx_sa_stt_provider_versions_provider_id", "sa_stt_provider_versions", ["provider_id"])

    op.add_column("sa_stt_models", sa.Column("version_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key("fk_sa_stt_models_version_id", "sa_stt_models", "sa_stt_provider_versions", ["version_id"], ["id"], ondelete="RESTRICT")

    # Backfill. left(..., 41) keeps "<code>-default" inside the 50 characters the code check allows.
    op.execute(
        sa.text(
            "INSERT INTO sa_stt_provider_versions (provider_id, version_code, display_name) "
            "SELECT p.id, left(p.provider_code, 41) || '-default', 'no version provided' "
            "FROM sa_stt_providers p WHERE EXISTS (SELECT 1 FROM sa_stt_models m WHERE m.provider_id = p.id)"
        )
    )
    op.execute(sa.text("UPDATE sa_stt_models m SET version_id = v.id FROM sa_stt_provider_versions v WHERE v.provider_id = m.provider_id"))
    op.alter_column("sa_stt_models", "version_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
    op.create_index("idx_sa_stt_models_version_id", "sa_stt_models", ["version_id"])

    # The provider code goes. A provider is found by its id; its name is unique, case ignored.
    op.drop_constraint("ck_sa_stt_providers_code", "sa_stt_providers", type_="check")
    op.drop_constraint("uq_sa_stt_providers_provider_code", "sa_stt_providers", type_="unique")
    op.drop_column("sa_stt_providers", "provider_code")
    op.execute(sa.text("CREATE UNIQUE INDEX uq_sa_stt_providers_name ON sa_stt_providers (lower(display_name))"))

    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS + STT_ACTIONS + VERSION_ACTIONS))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE 'stt\\_version\\_%'"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(OLD_ACTIONS + STT_ACTIONS))

    op.execute(sa.text("DROP INDEX uq_sa_stt_providers_name"))
    op.add_column("sa_stt_providers", sa.Column("provider_code", sa.String(length=50), nullable=True))
    # The nine seeded providers get their original codes. Any other provider gets a code made from its name.
    for name, code in SEEDED:
        op.execute(
            sa.text("UPDATE sa_stt_providers SET provider_code = :code WHERE display_name = :name AND provider_code IS NULL").bindparams(code=code, name=name)
        )
    op.execute(
        sa.text(
            "WITH base AS ("
            "  SELECT id, CASE WHEN length(s) >= 2 THEN s ELSE 'provider-' || left(id::text, 8) END AS b FROM ("
            "    SELECT id, left(btrim(lower(regexp_replace(display_name, '[^a-zA-Z0-9]+', '-', 'g')), '-'), 50) AS s"
            "    FROM sa_stt_providers WHERE provider_code IS NULL) x"
            "), ranked AS ("
            "  SELECT id, b, row_number() OVER (PARTITION BY b ORDER BY id) AS rn FROM base"
            ") "
            "UPDATE sa_stt_providers p SET provider_code = CASE WHEN r.rn = 1 THEN r.b ELSE left(r.b, 45) || '-' || r.rn END "
            "FROM ranked r WHERE p.id = r.id"
        )
    )
    op.alter_column("sa_stt_providers", "provider_code", existing_type=sa.String(length=50), nullable=False)
    op.create_unique_constraint("uq_sa_stt_providers_provider_code", "sa_stt_providers", ["provider_code"])
    op.create_check_constraint("ck_sa_stt_providers_code", "sa_stt_providers", "provider_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'")

    op.drop_index("idx_sa_stt_models_version_id", table_name="sa_stt_models")
    op.drop_constraint("fk_sa_stt_models_version_id", "sa_stt_models", type_="foreignkey")
    op.drop_column("sa_stt_models", "version_id")
    op.drop_table("sa_stt_provider_versions")
