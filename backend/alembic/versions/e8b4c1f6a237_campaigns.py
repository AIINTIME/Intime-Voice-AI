"""Outbound campaigns: campaigns, per-contact progress, and campaign links on calls.

Revision ID: e8b4c1f6a237
Revises: d7a3b9e5c120
Create Date: 2026-11-02 16:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'e8b4c1f6a237'
down_revision: Union[str, None] = 'd7a3b9e5c120'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'campaigns',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('agent_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('agents.id'), nullable=False),
        sa.Column('status', sa.String(), server_default='draft', nullable=False),
        sa.Column('client', sa.String(), nullable=True),
        sa.Column('audience_tags', postgresql.ARRAY(sa.String()), server_default='{}', nullable=False),
        sa.Column('skip_dnd', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('require_consent', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('start_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('window_days', sa.JSON(), nullable=False),
        sa.Column('window_start', sa.String(), server_default='09:00', nullable=False),
        sa.Column('window_end', sa.String(), server_default='21:00', nullable=False),
        sa.Column('timezone', sa.String(), server_default='Asia/Kolkata', nullable=False),
        sa.Column('max_concurrency', sa.Integer(), server_default='1', nullable=False),
        sa.Column('max_attempts', sa.Integer(), server_default='2', nullable=False),
        sa.Column('retry_delay_minutes', sa.Integer(), server_default='60', nullable=False),
        sa.Column('created_by', sa.String(), server_default='Admin', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_campaigns_status', 'campaigns', ['status'])
    op.create_index('ix_campaigns_client', 'campaigns', ['client'])

    op.create_table(
        'campaign_contacts',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('campaign_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('campaigns.id', ondelete='CASCADE'), nullable=False),
        sa.Column('contact_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('contacts.id', ondelete='SET NULL'), nullable=True),
        sa.Column('phone', sa.String(), nullable=False),
        sa.Column('name', sa.String(), server_default='', nullable=False),
        sa.Column('status', sa.String(), server_default='pending', nullable=False),
        sa.Column('attempts', sa.Integer(), server_default='0', nullable=False),
        sa.Column('next_attempt_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('last_attempt_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_call_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('last_disposition', sa.String(), nullable=True),
        sa.Column('skip_reason', sa.String(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('campaign_id', 'phone', name='uq_campaign_contacts_campaign_phone'),
    )
    op.create_index('ix_campaign_contacts_campaign_id', 'campaign_contacts', ['campaign_id'])
    op.create_index('ix_campaign_contacts_status', 'campaign_contacts', ['status'])

    op.add_column('calls', sa.Column('campaign_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('campaigns.id', ondelete='SET NULL'), nullable=True))
    op.add_column('calls', sa.Column('campaign_contact_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('campaign_contacts.id', ondelete='SET NULL'), nullable=True))
    op.create_index('ix_calls_campaign_id', 'calls', ['campaign_id'])


def downgrade() -> None:
    op.drop_index('ix_calls_campaign_id', table_name='calls')
    op.drop_column('calls', 'campaign_contact_id')
    op.drop_column('calls', 'campaign_id')
    op.drop_table('campaign_contacts')
    op.drop_table('campaigns')
