"""agents: make client optional

The builder's Basic Settings tab was reduced to the prompt editor to match the reference
layout, so there is no longer anywhere to capture a client when creating an agent. Mirrors the
same relaxation already applied to Contacts in c9f1a2b3d4e5.

Revision ID: f1b8d3c9a742
Revises: e4a7c1b8f206
Create Date: 2026-08-21 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f1b8d3c9a742'
down_revision: Union[str, None] = 'e4a7c1b8f206'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column('agents', 'client', existing_type=sa.String(), nullable=True)


def downgrade() -> None:
    # Rows created without a client would violate the restored NOT NULL, so give them a
    # placeholder rather than failing the downgrade outright.
    op.execute("UPDATE agents SET client = '' WHERE client IS NULL")
    op.alter_column('agents', 'client', existing_type=sa.String(), nullable=False)
