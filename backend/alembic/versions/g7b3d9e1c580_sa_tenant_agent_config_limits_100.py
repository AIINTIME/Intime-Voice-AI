"""sa_tenant_agent_config: versions per agent up to 100, new defaults of 50 agents and 50 versions

Revision ID: g7b3d9e1c580
Revises: f6a2c8d0b479
Create Date: 2026-12-14

Studio Controls > Agent Config limits change:

  max_versions_per_agent  allowed range 1 to 50  ->  1 to 100   (check ck_sa_tenant_agent_config_max_versions_per_agent)
  max_agents              allowed range stays 1 to 100
  max_agents              column default 10  ->  50
  max_versions_per_agent  column default 5   ->  50

Rows already saved are not changed. A tenant with no row reads the defaults, so it now reads 50 agents and 50 versions
(the tenant app reads "no row" the same way). A row that was created with the old column default keeps its old value.

Additive: a wider check rule and new column defaults. No table, column, foreign key or audit action changes.

Rollback: `alembic downgrade -1` puts back the 1 to 50 rule and the 10 and 5 defaults. It FAILS if a tenant already has more than
50 versions saved, because the old rule would refuse that row. That is deliberate: lower those rows first.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "g7b3d9e1c580"
down_revision: Union[str, None] = "f6a2c8d0b479"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "sa_tenant_agent_config"
VERSIONS_CHECK = "ck_sa_tenant_agent_config_max_versions_per_agent"


def _set_versions_rule(upper: int) -> None:
    op.drop_constraint(VERSIONS_CHECK, TABLE, type_="check")
    op.create_check_constraint(VERSIONS_CHECK, TABLE, f"max_versions_per_agent BETWEEN 1 AND {upper}")


def upgrade() -> None:
    _set_versions_rule(100)
    op.alter_column(TABLE, "max_agents", existing_type=sa.Integer(), existing_nullable=False, server_default=sa.text("50"))
    op.alter_column(TABLE, "max_versions_per_agent", existing_type=sa.Integer(), existing_nullable=False, server_default=sa.text("50"))


def downgrade() -> None:
    op.alter_column(TABLE, "max_versions_per_agent", existing_type=sa.Integer(), existing_nullable=False, server_default=sa.text("5"))
    op.alter_column(TABLE, "max_agents", existing_type=sa.Integer(), existing_nullable=False, server_default=sa.text("10"))
    _set_versions_rule(50)
