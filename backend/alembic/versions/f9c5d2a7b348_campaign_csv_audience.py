"""Campaigns can start from an uploaded CSV that is kept only inside the campaign (never added to Contacts).

Revision ID: f9c5d2a7b348
Revises: e8b4c1f6a237
Create Date: 2026-11-03 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f9c5d2a7b348'
down_revision: Union[str, None] = 'e8b4c1f6a237'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('campaigns', sa.Column('audience_source', sa.String(), server_default='contacts', nullable=False))
    op.add_column('campaign_contacts', sa.Column('email', sa.String(), nullable=True))
    op.add_column('campaign_contacts', sa.Column('tags', postgresql.ARRAY(sa.String()), server_default='{}', nullable=False))


def downgrade() -> None:
    op.drop_column('campaign_contacts', 'tags')
    op.drop_column('campaign_contacts', 'email')
    op.drop_column('campaigns', 'audience_source')
