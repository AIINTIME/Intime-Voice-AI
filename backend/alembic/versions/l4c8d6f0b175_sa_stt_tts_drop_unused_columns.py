"""sa_stt_*, sa_tts_*: drop the columns the app no longer uses

Revision ID: l4c8d6f0b175
Revises: k3b7c5e9a064
Create Date: 2026-11-29

The first STT design checked the key and the model with the provider, and asked for a URL on every model. Those checks are gone, and the
app never reads the columns that held their results. They are removed from the STT tables and from the TTS tables (same shape).

  Providers (6): auth_type, key_status, last_validated_at, credit_status, credit_check_method, credit_checked_at.
  Models (12): api_base_url, streaming_endpoint, api_version, transport_protocol, supports_streaming, supports_batch,
               supports_multilingual, supported_languages, provider_config, model_status, model_checked_at, unverified_accepted.

The checks on those columns go with them. The unique model name used api_version, so
uq_sa_<kind>_models_provider_code_version (provider_id, model_code, COALESCE(api_version, '')) becomes
uq_sa_<kind>_models_provider_code (provider_id, model_code). The save already refuses a repeated name inside a provider. If the database
holds two models with one name under one provider (it should not), the upgrade stops with a clear message and changes nothing.

HARD TO UNDO: whatever the dropped columns hold is lost (old check results, model URLs). Take a backup first. The downgrade puts the
columns back with their old defaults and checks, but not their values (api_base_url comes back empty).

BREAKING for anything outside this backend that reads one of these columns.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "l4c8d6f0b175"
down_revision: Union[str, None] = "k3b7c5e9a064"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

KINDS = ("stt", "tts")

PROVIDER_CHECKS = {
    "auth_type": "auth_type IN ('api_key','service_account','application_default_credentials')",
    "adc_no_secret": "auth_type <> 'application_default_credentials' OR encrypted_credentials IS NULL",
    "key_status": "key_status IN ('unchecked','valid','rejected','unverified')",
    "credit_status": "credit_status IN ('unknown','available','exhausted','restricted')",
    "credit_method": "credit_check_method IS NULL OR credit_check_method IN "
    "('balance_api','subscription_api','inference_test','provider_error','unsupported')",
}
MODEL_CHECKS = {
    "transport": "transport_protocol IN ('http','websocket','grpc')",
    "status": "model_status IN ('unchecked','valid','invalid','access_denied','unverified')",
}
PROVIDER_COLUMNS = ("auth_type", "key_status", "last_validated_at", "credit_status", "credit_check_method", "credit_checked_at")
MODEL_COLUMNS = (
    "api_base_url", "streaming_endpoint", "api_version", "transport_protocol", "supports_streaming", "supports_batch",
    "supports_multilingual", "supported_languages", "provider_config", "model_status", "model_checked_at", "unverified_accepted",
)


def upgrade() -> None:
    bind = op.get_bind()
    for kind in KINDS:
        models = f"sa_{kind}_models"
        duplicates = bind.execute(
            sa.text(f"SELECT count(*) FROM (SELECT 1 FROM {models} GROUP BY provider_id, model_code HAVING count(*) > 1) d")
        ).scalar()
        if duplicates:
            raise RuntimeError(
                f"{duplicates} {kind.upper()} model name(s) appear more than once under one provider. Rename or delete the copies, then run the upgrade again."
            )

    for kind in KINDS:
        models = f"sa_{kind}_models"
        providers = f"sa_{kind}_providers"
        for name in PROVIDER_CHECKS:
            op.drop_constraint(f"ck_sa_{kind}_providers_{name}", providers, type_="check")
        for name in MODEL_CHECKS:
            op.drop_constraint(f"ck_sa_{kind}_models_{name}", models, type_="check")
        op.execute(sa.text(f"DROP INDEX uq_sa_{kind}_models_provider_code_version"))
        for column in PROVIDER_COLUMNS:
            op.drop_column(providers, column)
        for column in MODEL_COLUMNS:
            op.drop_column(models, column)
        op.create_index(f"uq_sa_{kind}_models_provider_code", models, ["provider_id", "model_code"], unique=True)


def downgrade() -> None:
    for kind in KINDS:
        models = f"sa_{kind}_models"
        providers = f"sa_{kind}_providers"
        op.drop_index(f"uq_sa_{kind}_models_provider_code", table_name=models)

        op.add_column(providers, sa.Column("auth_type", sa.String(length=40), server_default=sa.text("'api_key'"), nullable=False))
        op.add_column(providers, sa.Column("key_status", sa.String(length=20), server_default=sa.text("'unchecked'"), nullable=False))
        op.add_column(providers, sa.Column("last_validated_at", sa.DateTime(timezone=True), nullable=True))
        op.add_column(providers, sa.Column("credit_status", sa.String(length=20), server_default=sa.text("'unknown'"), nullable=False))
        op.add_column(providers, sa.Column("credit_check_method", sa.String(length=20), nullable=True))
        op.add_column(providers, sa.Column("credit_checked_at", sa.DateTime(timezone=True), nullable=True))
        for name, expression in PROVIDER_CHECKS.items():
            op.create_check_constraint(f"ck_sa_{kind}_providers_{name}", providers, expression)

        op.add_column(models, sa.Column("api_base_url", sa.Text(), nullable=True))
        op.add_column(models, sa.Column("streaming_endpoint", sa.Text(), nullable=True))
        op.add_column(models, sa.Column("api_version", sa.String(length=50), nullable=True))
        op.add_column(models, sa.Column("transport_protocol", sa.String(length=20), server_default=sa.text("'http'"), nullable=False))
        op.add_column(models, sa.Column("supports_streaming", sa.Boolean(), server_default=sa.text("false"), nullable=False))
        op.add_column(models, sa.Column("supports_batch", sa.Boolean(), server_default=sa.text("true"), nullable=False))
        op.add_column(models, sa.Column("supports_multilingual", sa.Boolean(), server_default=sa.text("false"), nullable=False))
        op.add_column(models, sa.Column("supported_languages", postgresql.JSONB(), nullable=True))
        op.add_column(models, sa.Column("provider_config", postgresql.JSONB(), nullable=True))
        op.add_column(models, sa.Column("model_status", sa.String(length=20), server_default=sa.text("'unchecked'"), nullable=False))
        op.add_column(models, sa.Column("model_checked_at", sa.DateTime(timezone=True), nullable=True))
        op.add_column(models, sa.Column("unverified_accepted", sa.Boolean(), server_default=sa.text("false"), nullable=False))
        for name, expression in MODEL_CHECKS.items():
            op.create_check_constraint(f"ck_sa_{kind}_models_{name}", models, expression)
        op.execute(
            sa.text(
                f"CREATE UNIQUE INDEX uq_sa_{kind}_models_provider_code_version ON {models} (provider_id, model_code, COALESCE(api_version, ''))"
            )
        )
