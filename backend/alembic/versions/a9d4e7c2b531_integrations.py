"""add integrations table (real "Connect External" account-level data connections)

Replaces the previous mock-only Integrations section (3 tabs of hardcoded fake CRM cards —
Salesforce, HubSpot, Zoho, etc. — none ever persisted). An Integration is a generic webhook
connection (most often pointed at an n8n/Zapier/Make endpoint, which already handles the
CRM-specific translation work) — deliberately a separate entity from the existing `tools` table,
since a Tool is something one agent calls mid-conversation, while an Integration is an
account-level data pipe, optionally scoped to one or more agents via `agent_ids`.

Revision ID: a9d4e7c2b531
Revises: f3c7a1d9e824
Create Date: 2026-10-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'a9d4e7c2b531'
down_revision: Union[str, None] = 'f3c7a1d9e824'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'integrations',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('url', sa.String(), nullable=False),
        sa.Column('headers', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('agent_ids', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    op.drop_table('integrations')
