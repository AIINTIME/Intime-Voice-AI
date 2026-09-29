"""add phone_numbers table (inbound calling)

Revision ID: d8f2a4c1e930
Revises: c7d3e9a5f210
Create Date: 2026-09-29 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'd8f2a4c1e930'
down_revision: Union[str, None] = 'c7d3e9a5f210'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'phone_numbers',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('number', sa.String(), nullable=False),
        sa.Column('label', sa.String(), nullable=True),
        sa.Column('agent_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('enabled', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('livekit_inbound_trunk_id', sa.String(), nullable=True),
        sa.Column('livekit_dispatch_rule_id', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['agent_id'], ['agents.id']),
        sa.UniqueConstraint('number'),
    )
    op.create_index('ix_phone_numbers_number', 'phone_numbers', ['number'])


def downgrade() -> None:
    op.drop_index('ix_phone_numbers_number', table_name='phone_numbers')
    op.drop_table('phone_numbers')
