"""Read-only view of the Super Admin's model registry and per-tenant allocations (Settings > Model & AI Preferences).

These tables belong to the Super Admin application. This application only READS them, to know which LLM models and which
STT / TTS providers and models a company may use. They are described here as plain Core tables on their OWN MetaData, not on
`Base`, so Alembic never tries to create or change them (alembic/env.py also skips the `sa_` family) and no model for them
is mapped. Only the columns that are read are listed. No credential, key or balance column is declared, so none can be
selected by mistake.

Because these are not ORM models, the tenant guard (app/tenant_guard.py) does NOT filter them. Every query in
app/services/ai_preferences.py filters on `tenant_id` explicitly.
"""

import sqlalchemy as sa

sa_metadata = sa.MetaData()


def _providers(name: str, *extra: sa.Column) -> sa.Table:
    return sa.Table(
        name,
        sa_metadata,
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("display_name", sa.String, nullable=False),
        sa.Column("is_active", sa.Boolean, nullable=False),
        sa.Column("sort_order", sa.Integer, nullable=False, default=0),
        *extra,
    )


def _models(name: str, providers: str) -> sa.Table:
    return sa.Table(
        name,
        sa_metadata,
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("provider_id", sa.Uuid, sa.ForeignKey(f"{providers}.id"), nullable=False),
        sa.Column("model_code", sa.String, nullable=False),
        sa.Column("display_name", sa.String, nullable=False),
        sa.Column("is_active", sa.Boolean, nullable=False),
        sa.Column("is_deprecated", sa.Boolean, nullable=False),
        sa.Column("sort_order", sa.Integer, nullable=False, default=0),
    )


def _provider_allocations(name: str, providers: str) -> sa.Table:
    return sa.Table(
        name,
        sa_metadata,
        sa.Column("tenant_id", sa.Uuid, nullable=False),
        sa.Column("provider_id", sa.Uuid, sa.ForeignKey(f"{providers}.id"), nullable=False),
        sa.Column("is_enabled", sa.Boolean, nullable=False),
    )


# ---- LLM
sa_llm_providers = _providers("sa_llm_providers", sa.Column("provider_code", sa.String, nullable=False))
sa_llm_models = _models("sa_llm_models", "sa_llm_providers")
sa_tenant_llm_provider_allocations = _provider_allocations("sa_tenant_llm_provider_allocations", "sa_llm_providers")
sa_tenant_llm_allocations = sa.Table(
    "sa_tenant_llm_allocations",
    sa_metadata,
    sa.Column("tenant_id", sa.Uuid, nullable=False),
    sa.Column("model_id", sa.Uuid, sa.ForeignKey("sa_llm_models.id"), nullable=False),
    sa.Column("provider_id", sa.Uuid, nullable=False),
    sa.Column("is_enabled", sa.Boolean, nullable=False),
    sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
    sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
)

# ---- STT
sa_stt_providers = _providers("sa_stt_providers")
sa_stt_models = _models("sa_stt_models", "sa_stt_providers")
sa_tenant_stt_provider_allocations = _provider_allocations("sa_tenant_stt_provider_allocations", "sa_stt_providers")
sa_tenant_stt_allocations = sa.Table(
    "sa_tenant_stt_allocations",
    sa_metadata,
    sa.Column("tenant_id", sa.Uuid, nullable=False),
    sa.Column("model_id", sa.Uuid, sa.ForeignKey("sa_stt_models.id"), nullable=False),
    sa.Column("provider_id", sa.Uuid, nullable=False),
    sa.Column("is_enabled", sa.Boolean, nullable=False),
)

# ---- TTS
sa_tts_providers = _providers("sa_tts_providers")
sa_tts_models = _models("sa_tts_models", "sa_tts_providers")
sa_tenant_tts_provider_allocations = _provider_allocations("sa_tenant_tts_provider_allocations", "sa_tts_providers")
sa_tenant_tts_allocations = sa.Table(
    "sa_tenant_tts_allocations",
    sa_metadata,
    sa.Column("tenant_id", sa.Uuid, nullable=False),
    sa.Column("model_id", sa.Uuid, sa.ForeignKey("sa_tts_models.id"), nullable=False),
    sa.Column("provider_id", sa.Uuid, nullable=False),
    sa.Column("is_enabled", sa.Boolean, nullable=False),
)

# ---- Agent limits (one row per tenant; no row means the Super Admin has set no limit)
sa_tenant_agent_config = sa.Table(
    "sa_tenant_agent_config",
    sa_metadata,
    sa.Column("tenant_id", sa.Uuid, primary_key=True),
    sa.Column("max_agents", sa.Integer, nullable=False),
    sa.Column("max_versions_per_agent", sa.Integer, nullable=False),
)
