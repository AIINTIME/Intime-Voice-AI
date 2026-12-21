"""sa_tenant_data_retention: allow 1 day as the lowest value

Revision ID: j0e6a2b4c813
Revises: i9d5f1a3e702
Create Date: 2026-12-15

The Data retention slider now starts at 1 day (for now, so a short retention can be tried). The allowed values are
1, 30, 60, 90, 120, 150 and 180 days. Before, they were 30 to 180 in steps of 30.

The two old checks (range 30 to 180, multiple of 30) are replaced by one:

  retention_days = 1 OR (retention_days BETWEEN 30 AND 180 AND retention_days % 30 = 0)

Every saved row (30 to 180, multiple of 30) still passes, so nothing is rewritten. Default stays 90. No SaaS table is changed.

Rollback: `alembic downgrade -1`. It puts the two old checks back. It refuses to run while any tenant is set to 1 day: change those
tenants to 30 days or more first.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "j0e6a2b4c813"
down_revision: Union[str, None] = "i9d5f1a3e702"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "sa_tenant_data_retention"
RANGE, STEP, ALLOWED = (
    "ck_sa_tenant_data_retention_days_range",
    "ck_sa_tenant_data_retention_days_step",
    "ck_sa_tenant_data_retention_days_allowed",
)


def upgrade() -> None:
    op.drop_constraint(RANGE, TABLE, type_="check")
    op.drop_constraint(STEP, TABLE, type_="check")
    op.create_check_constraint(ALLOWED, TABLE, "retention_days = 1 OR (retention_days BETWEEN 30 AND 180 AND retention_days % 30 = 0)")


def downgrade() -> None:
    one_day = op.get_bind().execute(sa.text(f"SELECT count(*) FROM {TABLE} WHERE retention_days < 30")).scalar_one()
    if one_day:
        raise RuntimeError(f"{one_day} tenant(s) are set to 1 day. Change them to 30 days or more, then downgrade.")
    op.drop_constraint(ALLOWED, TABLE, type_="check")
    op.create_check_constraint(RANGE, TABLE, "retention_days BETWEEN 30 AND 180")
    op.create_check_constraint(STEP, TABLE, "retention_days % 30 = 0")
