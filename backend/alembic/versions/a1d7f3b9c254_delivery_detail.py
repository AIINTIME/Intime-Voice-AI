"""integration_deliveries.detail: what a successful delivery actually did

Connectors report a short outcome ("Task logged on Lead 00Q…", "Saved call-….json", "Row inserted");
the delivery log shows it next to the status.

Revision ID: a1d7f3b9c254
Revises: f6c2e8a4b139
Create Date: 2026-11-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1d7f3b9c254'
down_revision: Union[str, None] = 'f6c2e8a4b139'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('integration_deliveries', sa.Column('detail', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('integration_deliveries', 'detail')
