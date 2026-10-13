"""add playground_sessions (persist Test Agent text-chat conversations)

Previously the Agent Studio "Test Agent" text-chat was entirely stateless — every conversation
lived only in the frontend's React state and was lost when the modal closed. This table gives it
real persistence, one row per conversation, with `messages` as a flat JSON list of {role, content}
— same shape/convention as Call.transcript, not a normalized child table (matches every other
chat-turn-list column in this schema).

Revision ID: c5a8e2f4b916
Revises: b4f6d9e1c3a7
Create Date: 2026-10-12 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c5a8e2f4b916'
down_revision: Union[str, None] = 'b4f6d9e1c3a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'playground_sessions',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('agent_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('messages', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(['agent_id'], ['agents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_playground_sessions_agent_id', 'playground_sessions', ['agent_id'])


def downgrade() -> None:
    op.drop_index('ix_playground_sessions_agent_id', table_name='playground_sessions')
    op.drop_table('playground_sessions')
