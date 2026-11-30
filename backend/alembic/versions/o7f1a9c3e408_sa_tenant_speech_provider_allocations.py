"""sa_tenant_stt_provider_allocations, sa_tenant_tts_provider_allocations: give a speech provider to a tenant first, with an amount in the provider's unit

Revision ID: o7f1a9c3e408
Revises: n6e0f8b2d397
Create Date: 2026-11-30

The same provider step the LLMs got (n6e0f8b2d397), for STT and for TTS:

  1. sa_tenant_<kind>_provider_allocations: one row per tenant and provider. is_enabled says the provider is given to the tenant.
     balance_unit and balance_value are what the tenant was given: credits or minutes, the unit being the provider's own balance_unit from
     Settings (the app keeps the two in step and renames the unit on every tenant row when the provider's unit changes). All the tenants
     together can hold at most the provider's balance_value from Settings: the app enforces that, strictly, while saving.
  2. Backfill: every tenant and provider that already has a model allocation gets a provider row. It is enabled when at least one of those
     model allocations is enabled AND the provider is on in Settings (a provider that is off is off for every tenant); its amount is 0, and its unit is the provider's current balance_unit (empty for providers with no
     balance yet). Nobody loses access.
  3. sa_tenant_<kind>_allocations gets a required provider_id (filled from the model) and two foreign keys: (model_id, provider_id) must match
     a model and its OWN provider, and (tenant_id, provider_id) must exist in the provider allocations. A model allocation without its
     provider allocation can no longer be stored. The foreign key checks that the provider row EXISTS; whether it is switched ON is the access
     rule's job (app/modules/<kind>/access.py).
  4. sa_<kind>_models gets unique (id, provider_id) so the first foreign key can point at it.
  5. sa_audit_log: the action check also allows <kind>_palloc_enabled, _disabled, _limit and _unit.

A row with an amount must have a unit (check). Additive: no SaaS table is changed.

BREAKING for anything outside this backend that decides whether a tenant can use an STT or TTS model: the provider allocation must be enabled
too, and the amount a tenant was given lives in sa_tenant_<kind>_provider_allocations (count it once per provider, not per model).

Rollback: `alembic downgrade -1`. It deletes the *_palloc_* audit rows of STT and TTS first (the old check would reject them), drops the
foreign keys, the provider_id columns, the unique constraints and the new tables. The provider assignments and amounts are lost.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "o7f1a9c3e408"
down_revision: Union[str, None] = "n6e0f8b2d397"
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
    "stt_balance_updated", "tts_balance_updated",
    "llm_palloc_enabled", "llm_palloc_disabled", "llm_palloc_limit",
)
SPEECH_PALLOC_ACTIONS = tuple(f"{kind}_palloc_{what}" for kind in KINDS for what in ("enabled", "disabled", "limit", "unit"))


def _in(names: tuple[str, ...]) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def upgrade() -> None:
    for kind in KINDS:
        pa = f"sa_tenant_{kind}_provider_allocations"
        allocs = f"sa_tenant_{kind}_allocations"
        models = f"sa_{kind}_models"
        providers = f"sa_{kind}_providers"
        op.create_table(
            pa,
            sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
            sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=False),
            sa.Column("is_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
            sa.Column("balance_unit", sa.String(length=10), nullable=True),
            sa.Column("balance_value", sa.Numeric(18, 2), server_default=sa.text("0"), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name=f"fk_{pa}_tenant_id", ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["provider_id"], [f"{providers}.id"], name=f"fk_{pa}_provider_id", ondelete="RESTRICT"),
            sa.UniqueConstraint("tenant_id", "provider_id", name=f"uq_{pa}_tenant_provider"),
            sa.CheckConstraint("balance_value >= 0", name=f"ck_{pa}_value"),
            sa.CheckConstraint("balance_unit IS NULL OR balance_unit IN ('credits','minutes')", name=f"ck_{pa}_unit"),
            sa.CheckConstraint("balance_unit IS NOT NULL OR balance_value = 0", name=f"ck_{pa}_unit_with_value"),
        )
        op.create_index(f"idx_{pa}_tenant_id", pa, ["tenant_id"])
        op.create_index(f"idx_{pa}_tenant_enabled", pa, ["tenant_id", "is_enabled"])

        # Backfill: a provider row for every tenant and provider that already has a model allocation. Amount 0, the provider's unit.
        op.execute(
            sa.text(
                f"INSERT INTO {pa} (tenant_id, provider_id, is_enabled, balance_unit, balance_value) "
                f"SELECT a.tenant_id, m.provider_id, bool_or(a.is_enabled) AND p.is_active, p.balance_unit, 0 "
                f"FROM {allocs} a JOIN {models} m ON m.id = a.model_id JOIN {providers} p ON p.id = m.provider_id "
                f"GROUP BY a.tenant_id, m.provider_id, p.balance_unit, p.is_active"
            )
        )

        # The model allocation learns its provider, then the database enforces the dependency.
        op.add_column(allocs, sa.Column("provider_id", postgresql.UUID(as_uuid=True), nullable=True))
        op.execute(sa.text(f"UPDATE {allocs} a SET provider_id = m.provider_id FROM {models} m WHERE m.id = a.model_id"))
        op.alter_column(allocs, "provider_id", existing_type=postgresql.UUID(as_uuid=True), nullable=False)
        op.create_unique_constraint(f"uq_{models}_id_provider", models, ["id", "provider_id"])
        op.create_foreign_key(
            f"fk_{allocs}_model_provider", allocs, models, ["model_id", "provider_id"], ["id", "provider_id"], ondelete="RESTRICT"
        )
        op.create_foreign_key(
            f"fk_{allocs}_tenant_provider", allocs, pa, ["tenant_id", "provider_id"], ["tenant_id", "provider_id"], ondelete="RESTRICT"
        )
        op.create_index(f"idx_{allocs}_tenant_provider", allocs, ["tenant_id", "provider_id"])

    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(PRIOR_ACTIONS + SPEECH_PALLOC_ACTIONS))


def downgrade() -> None:
    # The old check rejects the *_palloc_* actions of STT and TTS, so those rows go first.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE 'stt\\_palloc\\_%' OR action LIKE 'tts\\_palloc\\_%'"))
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(PRIOR_ACTIONS))

    for kind in KINDS:
        pa = f"sa_tenant_{kind}_provider_allocations"
        allocs = f"sa_tenant_{kind}_allocations"
        models = f"sa_{kind}_models"
        op.drop_index(f"idx_{allocs}_tenant_provider", table_name=allocs)
        op.drop_constraint(f"fk_{allocs}_tenant_provider", allocs, type_="foreignkey")
        op.drop_constraint(f"fk_{allocs}_model_provider", allocs, type_="foreignkey")
        op.drop_constraint(f"uq_{models}_id_provider", models, type_="unique")
        op.drop_column(allocs, "provider_id")
        op.drop_table(pa)
