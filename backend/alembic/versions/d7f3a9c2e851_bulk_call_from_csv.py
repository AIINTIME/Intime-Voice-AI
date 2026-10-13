"""add ad-hoc caller name/phone to calls + scheduled_calls (Bulk Call from CSV)

Supports placing calls from an uploaded CSV without ever creating a Contact row (an explicit
product decision — these are one-off bulk-calling lists, not meant to become permanent contacts).
Since Call/ScheduledCall previously only ever got a caller's name/phone via a linked Contact,
calls with no Contact need somewhere else to hold that data so the Calls page can still display
the right name/phone and the agent can still greet the caller by name.

Revision ID: d7f3a9c2e851
Revises: c5a8e2f4b916
Create Date: 2026-10-13 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7f3a9c2e851'
down_revision: Union[str, None] = 'c5a8e2f4b916'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('calls', sa.Column('ad_hoc_caller_name', sa.String(), nullable=True))
    op.add_column('calls', sa.Column('ad_hoc_caller_phone', sa.String(), nullable=True))
    op.alter_column('scheduled_calls', 'contact_id', nullable=True)
    op.add_column('scheduled_calls', sa.Column('caller_name', sa.String(), nullable=True))
    op.add_column('scheduled_calls', sa.Column('caller_phone', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('scheduled_calls', 'caller_phone')
    op.drop_column('scheduled_calls', 'caller_name')
    op.alter_column('scheduled_calls', 'contact_id', nullable=False)
    op.drop_column('calls', 'ad_hoc_caller_phone')
    op.drop_column('calls', 'ad_hoc_caller_name')
