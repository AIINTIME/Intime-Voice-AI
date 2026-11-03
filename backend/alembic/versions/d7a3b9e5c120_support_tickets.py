"""Customer Support tickets: tickets, comments, attachments, activity events.

Revision ID: d7a3b9e5c120
Revises: c4f8a2d6e913
Create Date: 2026-11-02 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'd7a3b9e5c120'
down_revision: Union[str, None] = 'c4f8a2d6e913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_UUID_PK = dict(server_default=sa.text('gen_random_uuid()'), nullable=False)


def upgrade() -> None:
    op.create_table(
        'support_tickets',
        sa.Column('id', postgresql.UUID(as_uuid=True), **_UUID_PK),
        sa.Column('number', sa.Integer(), sa.Identity(start=1001), nullable=False),
        sa.Column('subject', sa.String(), nullable=False),
        sa.Column('description', sa.Text(), server_default='', nullable=False),
        sa.Column('client', sa.String(), nullable=True),
        sa.Column('category', sa.String(), server_default='general', nullable=False),
        sa.Column('priority', sa.String(), server_default='medium', nullable=False),
        sa.Column('status', sa.String(), server_default='open', nullable=False),
        sa.Column('reported_by', sa.String(), server_default='', nullable=False),
        sa.Column('assigned_to', sa.String(), nullable=True),
        sa.Column('related_call_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('calls.id', ondelete='SET NULL'), nullable=True),
        sa.Column('related_agent_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('agents.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_by_type', sa.String(), server_default='staff', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('number', name='uq_support_tickets_number'),
    )
    op.create_index('ix_support_tickets_client', 'support_tickets', ['client'])
    op.create_index('ix_support_tickets_status', 'support_tickets', ['status'])
    op.create_index('ix_support_tickets_updated_at', 'support_tickets', ['updated_at'])

    op.create_table(
        'support_ticket_comments',
        sa.Column('id', postgresql.UUID(as_uuid=True), **_UUID_PK),
        sa.Column('ticket_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('support_tickets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('author', sa.String(), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('is_internal_note', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_support_ticket_comments_ticket_id', 'support_ticket_comments', ['ticket_id'])

    op.create_table(
        'support_ticket_attachments',
        sa.Column('id', postgresql.UUID(as_uuid=True), **_UUID_PK),
        sa.Column('ticket_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('support_tickets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('comment_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('support_ticket_comments.id', ondelete='CASCADE'), nullable=True),
        sa.Column('filename', sa.String(), nullable=False),
        sa.Column('content_type', sa.String(), server_default='application/octet-stream', nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('storage_key', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_support_ticket_attachments_ticket_id', 'support_ticket_attachments', ['ticket_id'])

    op.create_table(
        'support_ticket_events',
        sa.Column('id', postgresql.UUID(as_uuid=True), **_UUID_PK),
        sa.Column('ticket_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('support_tickets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('actor', sa.String(), nullable=False),
        sa.Column('kind', sa.String(), nullable=False),
        sa.Column('from_value', sa.String(), nullable=True),
        sa.Column('to_value', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_support_ticket_events_ticket_id', 'support_ticket_events', ['ticket_id'])


def downgrade() -> None:
    op.drop_table('support_ticket_events')
    op.drop_table('support_ticket_attachments')
    op.drop_table('support_ticket_comments')
    op.drop_table('support_tickets')
