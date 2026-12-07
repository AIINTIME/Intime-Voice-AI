"""tenants.gstin: the company's GST number, unique when present

Revision ID: e2a7c4f9b613
Revises: b6f3a9d2e758
Create Date: 2026-11-25

Company sign-up now asks for an optional GSTIN. It is stored on the company (`tenants.gstin`, NULL when not given) and no
two companies may share one: a partial unique index covers only the rows that have a value, so many companies can leave it
empty. Nothing else changes: no data is rewritten, no other table is touched. This revision sits on top of the Super Admin
backend's two revisions (b5e2a8c1d647, b6f3a9d2e758), which share this database and its alembic_version table.
"""

import sqlalchemy as sa
from alembic import op

revision = "e2a7c4f9b613"
down_revision = "b6f3a9d2e758"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("tenants", sa.Column("gstin", sa.String(), nullable=True))
    op.create_index("uq_tenants_gstin", "tenants", ["gstin"], unique=True, postgresql_where=sa.text("gstin is not null"))


def downgrade() -> None:
    op.drop_index("uq_tenants_gstin", table_name="tenants")
    op.drop_column("tenants", "gstin")
