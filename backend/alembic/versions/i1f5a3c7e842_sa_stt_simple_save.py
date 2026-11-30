"""sa_stt_models: the API URL is optional again (STT is saved without any provider check)

Revision ID: i1f5a3c7e842
Revises: h9e4f2c6d130
Create Date: 2026-11-28

The Super Admin now saves a speech to text provider with only a name, an API key and an optional model name. Nothing is checked with the
provider, and no API URL is asked for, so a model has no address. api_base_url allows NULL again and the blank check is dropped.

The columns key_status, last_validated_at, credit_status, credit_check_method, credit_checked_at (providers) and model_status,
model_checked_at, unverified_accepted (models) are no longer used by the app. They are left in place on purpose: dropping them would lose
data for no gain, and the SaaS platform may still read them. Nothing is deleted.

Rollback: `alembic downgrade -1` puts the NOT NULL and the blank check back. It stops with a clear message if a model has no address, and
changes nothing in that case.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "i1f5a3c7e842"
down_revision: Union[str, None] = "h9e4f2c6d130"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint("ck_sa_stt_models_api_url", "sa_stt_models", type_="check")
    op.alter_column("sa_stt_models", "api_base_url", existing_type=sa.Text(), nullable=True)


def downgrade() -> None:
    missing = op.get_bind().execute(sa.text("SELECT count(*) FROM sa_stt_models WHERE api_base_url IS NULL OR btrim(api_base_url) = ''")).scalar()
    if missing:
        raise RuntimeError(f"{missing} STT model(s) have no API URL. The older shape needs one on every model. Give each one its URL, then run the downgrade again.")
    op.alter_column("sa_stt_models", "api_base_url", existing_type=sa.Text(), nullable=False)
    op.create_check_constraint("ck_sa_stt_models_api_url", "sa_stt_models", "btrim(api_base_url) <> ''")
