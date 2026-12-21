"""sa_telephony_providers: carrier credentials for Buy Phone Numbers, managed by the Super Admin

Revision ID: n2b6d4f8a913
Revises: k5a9c1e3b748
Create Date: 2026-12-17

Moves the "Buy Phone Numbers" carrier credentials (Twilio, Vobiz, AVOXI, Telnyx) out of the tenant app's `.env` and into the
database, so the Super Admin can set and rotate them without a deploy. Unlike the LLM/STT/TTS registries this is platform-wide,
not per-tenant (there is no per-tenant carrier choice today), and each carrier needs a different set of fields instead of one
uniform API key, so there are no models/versions/allocations tables — one row per carrier is enough:

  sa_telephony_providers
    id                       uuid, primary key
    provider_key             'twilio' | 'vobiz' | 'avoxi' | 'telnyx' — fixed: must match a app/services/number_providers/*
                             adapter in the tenant app's code, so this is a CHECK constraint, not free text
    display_name             shown on the Super Admin's Telephony screen
    is_active                can only be set true once every required field for that provider_key is present (app code)
    sort_order               the order carriers are tried / listed in
    credential_label         optional free note (which account this is) - never a credential value
    encrypted_credentials    AES-256-GCM ciphertext of one JSON object holding that carrier's fields (e.g. for twilio:
                             {"account_sid": "...", "auth_token": "...", "sip_trunk_sid": "..."}) - same key
                             (LLM_KEY_ENCRYPTION_KEY) and cipher as sa_llm_providers / sa_stt_providers / sa_tts_providers
    encryption_nonce         12 bytes, set together with encrypted_credentials or not at all
    created_at, updated_at

Seeded with all 4 carriers, off, no credentials - the Super Admin fills each in on first use.

The same revision lets sa_audit_log accept 7 new actions: telephony_provider_created, telephony_provider_updated,
telephony_provider_enabled, telephony_provider_disabled, telephony_provider_deleted, telephony_cred_set, telephony_cred_removed.
The allowed action list is read from the live constraint (not a frozen copy), so no action added by a later migration is lost.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It deletes the telephony_* audit rows first (the old check would reject them), puts back the
old action check, then drops sa_telephony_providers. Every stored credential is lost.
"""
import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "n2b6d4f8a913"
down_revision: Union[str, None] = "k5a9c1e3b748"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "sa_telephony_providers"
NEW_ACTIONS = (
    "telephony_provider_created", "telephony_provider_updated", "telephony_provider_enabled",
    "telephony_provider_disabled", "telephony_provider_deleted", "telephony_cred_set", "telephony_cred_removed",
)
SEED_PROVIDERS = (
    ("twilio", "Twilio", 10),
    ("vobiz", "Vobiz", 20),
    ("avoxi", "AVOXI", 30),
    ("telnyx", "Telnyx", 40),
)


def _in(names) -> str:
    return "action IN (" + ",".join(f"'{n}'" for n in names) + ")"


def _allowed_actions() -> list[str]:
    definition = op.get_bind().execute(
        sa.text("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'ck_sa_audit_log_action' AND conrelid = 'sa_audit_log'::regclass")
    ).scalar_one()
    return re.findall(r"'([a-z_]+)'", definition)


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider_key", sa.String(length=20), nullable=False),
        sa.Column("display_name", sa.String(length=100), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("credential_label", sa.String(length=100), nullable=True),
        sa.Column("encrypted_credentials", sa.LargeBinary(), nullable=True),
        sa.Column("encryption_nonce", sa.LargeBinary(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_sa_telephony_providers"),
        sa.UniqueConstraint("provider_key", name="uq_sa_telephony_providers_provider_key"),
        sa.CheckConstraint("provider_key IN ('twilio','vobiz','avoxi','telnyx')", name="ck_sa_telephony_providers_key"),
        sa.CheckConstraint(
            "(encrypted_credentials IS NULL AND encryption_nonce IS NULL) "
            "OR (encrypted_credentials IS NOT NULL AND encryption_nonce IS NOT NULL AND octet_length(encryption_nonce) = 12)",
            name="ck_sa_telephony_providers_cred_pair",
        ),
    )

    # Seed. Safe to run twice: a provider that is already there is left exactly as it is.
    for key, name, order in SEED_PROVIDERS:
        op.execute(
            sa.text(
                "INSERT INTO sa_telephony_providers (provider_key, display_name, sort_order, is_active) "
                "VALUES (:key, :name, :sort, false) ON CONFLICT (provider_key) DO NOTHING"
            ).bindparams(key=key, name=name, sort=order)
        )

    allowed = _allowed_actions()
    missing = [a for a in NEW_ACTIONS if a not in allowed]
    if missing:
        op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
        op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed + missing))


def downgrade() -> None:
    # The old check rejects telephony_* actions, so those rows go first.
    op.execute(sa.text("DELETE FROM sa_audit_log WHERE action LIKE 'telephony\\_%'"))
    allowed = [a for a in _allowed_actions() if a not in NEW_ACTIONS]
    op.drop_constraint("ck_sa_audit_log_action", "sa_audit_log", type_="check")
    op.create_check_constraint("ck_sa_audit_log_action", "sa_audit_log", _in(allowed))
    op.drop_table(TABLE)
