"""drop the view sa_llm_tenant_available_models and the function sa_llm_can_use_model

Revision ID: f7c2d9a4b618
Revises: e5a1c8d2f937
Create Date: 2026-11-27

Which tenant has which model lives in ONE table: sa_tenant_llm_allocations. The view and the function that sat on top of it were a
second place to look, and confusing, so they are dropped. No data is touched: a view stores nothing.

The rule "can this tenant use this model now" is unchanged. It is written once in backend code (app/modules/llm_registry/access.py):
provider on, provider has a key, model on and not deprecated, tenant allocation on and inside its dates.

Rollback: `alembic downgrade -1` recreates the view (with the model's api_base_url as its last column) and the function exactly as
they were before this revision.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "f7c2d9a4b618"
down_revision: Union[str, None] = "e5a1c8d2f937"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Frozen copy of the view as revision e5a1c8d2f937 left it. A migration must not import app code that can change later.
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
       a.period_end,
       m.api_base_url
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
    # The function reads the view, so it goes first.
    op.execute(sa.text("DROP FUNCTION IF EXISTS sa_llm_can_use_model(uuid, uuid)"))
    op.execute(sa.text("DROP VIEW IF EXISTS sa_llm_tenant_available_models"))


def downgrade() -> None:
    op.execute(sa.text(VIEW_SQL))
    op.execute(sa.text(FUNCTION_SQL))
