"""sa_telephony_providers: concurrent_calls, how many calls a carrier may run at once

Revision ID: l2c8e4a0f957
Revises: n2b6d4f8a913
Create Date: 2026-12-17

One new column on sa_telephony_providers, set in Settings > AI Service Console > Telephony > Edit credentials:

  concurrent_calls  whole number, 1 or more, default 3

Every carrier row gets 3 straight away (the column default), so nothing is backfilled and nothing is left empty. There is no upper
limit in the rule: the Super Admin chooses it. The value is not a secret, so unlike the credentials it is sent back to the screen.
This column only stores the number. The tenant app reads it and holds calls to that limit.

Additive only. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It drops the column and the check (the saved numbers are lost, every carrier is back to the tenant
app's own limit).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "l2c8e4a0f957"
down_revision: Union[str, None] = "n2b6d4f8a913"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "sa_telephony_providers"
CHECK = "ck_sa_telephony_providers_concurrent_calls"


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("concurrent_calls", sa.Integer(), server_default=sa.text("3"), nullable=False))
    op.create_check_constraint(CHECK, TABLE, "concurrent_calls >= 1")


def downgrade() -> None:
    op.drop_constraint(CHECK, TABLE, type_="check")
    op.drop_column(TABLE, "concurrent_calls")
