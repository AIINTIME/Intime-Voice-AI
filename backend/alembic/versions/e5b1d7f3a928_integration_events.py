"""integration event delivery: per-integration event settings + integration_deliveries outbox

Adds the settings an outbound-webhook integration needs (enabled / which events / whether to include
the transcript and a recording link / a signing secret) and the `integration_deliveries` outbox
table the background delivery loop works from. Existing integration rows (if any) get every event,
transcript and recording OFF, and enabled — i.e. the behaviour the page already implied.

Revision ID: e5b1d7f3a928
Revises: d3a9c5e7b214
Create Date: 2026-11-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'e5b1d7f3a928'
down_revision: Union[str, None] = 'd3a9c5e7b214'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ALL_EVENTS = '["call.ended","call.disposition_changed","lead.qualified"]'


def upgrade() -> None:
    op.add_column('integrations', sa.Column('enabled', sa.Boolean(), server_default=sa.true(), nullable=False))
    op.add_column('integrations', sa.Column('events', sa.JSON(), server_default=ALL_EVENTS, nullable=False))
    op.add_column('integrations', sa.Column('include_transcript', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column('integrations', sa.Column('include_recording', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column('integrations', sa.Column('signing_secret', sa.String(), nullable=True))

    op.create_table(
        'integration_deliveries',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('integration_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('event_type', sa.String(), nullable=False),
        sa.Column('call_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('payload', sa.JSON(), nullable=False),
        sa.Column('status', sa.String(), server_default='pending', nullable=False),  # pending | success | failed
        sa.Column('attempts', sa.Integer(), server_default='0', nullable=False),
        sa.Column('next_attempt_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('response_status', sa.Integer(), nullable=True),
        sa.Column('error', sa.String(), nullable=True),
        # "<event_type>:<call_id>" for events that must fire once per call (call.ended); NULL = no dedupe.
        sa.Column('dedupe_key', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('delivered_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['integration_id'], ['integrations.id'], ondelete='CASCADE'),
    )
    op.create_index('ix_integration_deliveries_due', 'integration_deliveries', ['status', 'next_attempt_at'])
    op.create_index('ix_integration_deliveries_integration', 'integration_deliveries', ['integration_id', 'created_at'])
    # Partial-NULL-safe: Postgres treats NULLs as distinct, so rows without a dedupe_key never collide.
    op.create_index(
        'uq_integration_deliveries_dedupe', 'integration_deliveries', ['integration_id', 'dedupe_key'], unique=True
    )


def downgrade() -> None:
    op.drop_index('uq_integration_deliveries_dedupe', table_name='integration_deliveries')
    op.drop_index('ix_integration_deliveries_integration', table_name='integration_deliveries')
    op.drop_index('ix_integration_deliveries_due', table_name='integration_deliveries')
    op.drop_table('integration_deliveries')
    op.drop_column('integrations', 'signing_secret')
    op.drop_column('integrations', 'include_recording')
    op.drop_column('integrations', 'include_transcript')
    op.drop_column('integrations', 'events')
    op.drop_column('integrations', 'enabled')
