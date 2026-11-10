"""call context: custom fields for {{context.<key>}} prompt placeholders and Tool call data

Revision ID: e7a2c9d4b861
Revises: d4b8e2a6c915
Create Date: 2026-11-10 14:00:00.000000

Per-person values an agent's prompt can read as {{context.<key>}} (and that Tools send to n8n as `callContext`):
  contacts.custom_fields            - saved Contacts
  campaign_contacts.custom_fields   - CSV campaign rows (these people never become Contacts)
  scheduled_calls.context           - Bulk Call / scheduled rows with no Contact (email + custom fields)
  calls.ad_hoc_context              - the same data copied onto a Call that has no linked Contact
All additive and nullable / defaulted, so code that doesn't know about them keeps working.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e7a2c9d4b861'
down_revision: Union[str, None] = 'd4b8e2a6c915'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('contacts', sa.Column('custom_fields', sa.JSON(), server_default=sa.text("'{}'"), nullable=False))
    op.add_column('campaign_contacts', sa.Column('custom_fields', sa.JSON(), server_default=sa.text("'{}'"), nullable=False))
    op.add_column('scheduled_calls', sa.Column('context', sa.JSON(), nullable=True))
    op.add_column('calls', sa.Column('ad_hoc_context', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('calls', 'ad_hoc_context')
    op.drop_column('scheduled_calls', 'context')
    op.drop_column('campaign_contacts', 'custom_fields')
    op.drop_column('contacts', 'custom_fields')
