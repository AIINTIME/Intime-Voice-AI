"""merge tenant storage settings and Super Admin audit heads; drop the default tenant on the two storage tables

Revision ID: f4a9c2e7b153
Revises: c5e8a1d3f742, c8d1f4a7e925
Create Date: 2026-11-25

Joins the tenant storage settings migration (dev_swapnanil) and the Super Admin audit log migration into one head.

One schema change: c5e8a1d3f742 created tenant_storage_settings and tenant_storage_consents with the old default tenant on
tenant_id. d4b8e1f6a307 removed that default from every other table, so these two follow the same rule: tenant_id has no
default and stays NOT NULL. The code (app/routers/organization_storage.py) always sets it from the logged-in user's company.
No row and no other column changes.

Rollback: `alembic downgrade -1` puts the default back on the same two tables.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f4a9c2e7b153'
down_revision: Union[str, None] = ('c5e8a1d3f742', 'c8d1f4a7e925')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_TENANT_SQL = "'5b27a0e0-f2bb-4843-b2a1-a66364e9f153'::uuid"
TABLES = ("tenant_storage_settings", "tenant_storage_consents")


def upgrade() -> None:
    for table in TABLES:
        op.execute(sa.text(f'ALTER TABLE "{table}" ALTER COLUMN tenant_id DROP DEFAULT'))


def downgrade() -> None:
    for table in TABLES:
        op.execute(sa.text(f'ALTER TABLE "{table}" ALTER COLUMN tenant_id SET DEFAULT {DEFAULT_TENANT_SQL}'))
