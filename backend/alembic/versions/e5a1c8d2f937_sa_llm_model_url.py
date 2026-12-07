"""sa_llm_models.api_base_url: the URL belongs to the model, not the provider

Revision ID: e5a1c8d2f937
Revises: d3e7b1f5a924
Create Date: 2026-11-27

One company can have several API URLs for its models (DeepSeek: https://api.deepseek.com and https://api.deepseek.com/anthropic).
So the full URL is stored on each model, and the provider keeps only its single API key.

  1. sa_llm_models.api_base_url TEXT NOT NULL. Every existing model gets its provider's current URL, so nothing changes for anyone.
     A model whose provider had no URL gets the placeholder https://unset.invalid, which the Super Admin fixes in Edit.
  2. sa_llm_providers.api_base_url is dropped, after step 1 has copied it. A provider with no models loses its stored URL (OpenRouter
     today): its first model carries it again.
  3. The unique rule on a model is now (provider, code, URL) instead of (provider, code): a model is its code AT its URL.
  4. View sa_llm_tenant_available_models gets one column at the END: api_base_url, the model's own URL. The other columns and the
     access rule are unchanged, so the SaaS reader keeps working and can now read each model's URL.

Rollback: `alembic downgrade -1`. It adds sa_llm_providers.api_base_url back and fills it from the provider's first model (the
well-known URL of the five seeded providers if it has none), restores the earlier view, then drops sa_llm_models.api_base_url.
A model's own URL, when it differs from its provider's first model, is lost on rollback. The rollback stops, changing nothing, if
a provider has the same model code at two URLs, because the older rule allows one.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "e5a1c8d2f937"
down_revision: Union[str, None] = "d3e7b1f5a924"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PLACEHOLDER_URL = "https://unset.invalid"

# The same select as before, plus api_base_url as the LAST column. CREATE OR REPLACE VIEW may only add columns at the end.
VIEW_COLUMNS = """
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
       a.period_end"""
VIEW_FROM = """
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
NEW_VIEW = "CREATE OR REPLACE VIEW sa_llm_tenant_available_models AS" + VIEW_COLUMNS + ",\n       m.api_base_url" + VIEW_FROM
OLD_VIEW = "CREATE VIEW sa_llm_tenant_available_models AS" + VIEW_COLUMNS + VIEW_FROM

FUNCTION_SQL = """
CREATE FUNCTION sa_llm_can_use_model(p_tenant_id uuid, p_model_id uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM sa_llm_tenant_available_models WHERE tenant_id = p_tenant_id AND model_id = p_model_id
    )
$$
"""

# Well-known URLs of the five seeded providers, for a rollback of a provider that has no model.
SEED_URLS = """
CASE provider_code
    WHEN 'openai' THEN 'https://api.openai.com/v1'
    WHEN 'anthropic' THEN 'https://api.anthropic.com'
    WHEN 'google' THEN 'https://generativelanguage.googleapis.com'
    WHEN 'groq' THEN 'https://api.groq.com/openai/v1'
    WHEN 'openrouter' THEN 'https://openrouter.ai/api/v1'
END
"""


def upgrade() -> None:
    op.add_column("sa_llm_models", sa.Column("api_base_url", sa.Text(), nullable=True))
    op.execute(
        sa.text(
            "UPDATE sa_llm_models m SET api_base_url = COALESCE(p.api_base_url, :placeholder) "
            "FROM sa_llm_providers p WHERE p.id = m.provider_id"
        ).bindparams(placeholder=PLACEHOLDER_URL)
    )
    op.alter_column("sa_llm_models", "api_base_url", existing_type=sa.Text(), nullable=False)
    # A model is its code AT its URL, so one provider can have the same model code at two URLs (for example DeepSeek's
    # OpenAI-style and Anthropic-style addresses).
    op.drop_constraint("uq_sa_llm_models_provider_code", "sa_llm_models", type_="unique")
    op.create_unique_constraint("uq_sa_llm_models_provider_code_url", "sa_llm_models", ["provider_id", "model_code", "api_base_url"])

    op.execute(sa.text(NEW_VIEW))
    op.drop_column("sa_llm_providers", "api_base_url")


def downgrade() -> None:
    op.add_column("sa_llm_providers", sa.Column("api_base_url", sa.Text(), nullable=True))
    op.execute(
        sa.text(
            "UPDATE sa_llm_providers p SET api_base_url = ("
            "SELECT m.api_base_url FROM sa_llm_models m WHERE m.provider_id = p.id ORDER BY m.sort_order, m.model_code LIMIT 1)"
        )
    )
    op.execute(sa.text("UPDATE sa_llm_providers SET api_base_url = " + SEED_URLS + " WHERE api_base_url IS NULL"))

    # The view loses a column, which CREATE OR REPLACE cannot do: drop it (and the function that reads it) and recreate both.
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_llm_can_use_model(uuid, uuid)"))
    op.execute(sa.text("DROP VIEW IF EXISTS sa_llm_tenant_available_models"))
    op.execute(sa.text(OLD_VIEW))
    op.execute(sa.text(FUNCTION_SQL))

    # Fails, and rolls the whole downgrade back, if one provider has the same model code at two URLs.
    op.drop_constraint("uq_sa_llm_models_provider_code_url", "sa_llm_models", type_="unique")
    op.create_unique_constraint("uq_sa_llm_models_provider_code", "sa_llm_models", ["provider_id", "model_code"])
    op.drop_column("sa_llm_models", "api_base_url")
