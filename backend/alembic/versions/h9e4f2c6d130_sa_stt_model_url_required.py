"""sa_stt_models: the API URL of a model is compulsory

Revision ID: h9e4f2c6d130
Revises: g8d3e1b5c029
Create Date: 2026-11-27

The SaaS platform reads sa_stt_models to know where to call each model, so every model must say where. api_base_url becomes NOT NULL,
and a new check refuses an empty (or blank) value. The backend already requires it and checks it is the provider's own https address.

If a model with no URL exists, the upgrade stops with a clear message and changes nothing. The real database had no STT models when
this was written. Rollback: `alembic downgrade -1` drops the check and allows an empty URL again. No data is touched either way.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "h9e4f2c6d130"
down_revision: Union[str, None] = "g8d3e1b5c029"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    missing = op.get_bind().execute(sa.text("SELECT count(*) FROM sa_stt_models WHERE api_base_url IS NULL OR btrim(api_base_url) = ''")).scalar()
    if missing:
        raise RuntimeError(f"{missing} STT model(s) have no API URL. Give each one its URL (or delete it), then run the upgrade again.")
    op.alter_column("sa_stt_models", "api_base_url", existing_type=sa.Text(), nullable=False)
    op.create_check_constraint("ck_sa_stt_models_api_url", "sa_stt_models", "btrim(api_base_url) <> ''")


def downgrade() -> None:
    op.drop_constraint("ck_sa_stt_models_api_url", "sa_stt_models", type_="check")
    op.alter_column("sa_stt_models", "api_base_url", existing_type=sa.Text(), nullable=True)
