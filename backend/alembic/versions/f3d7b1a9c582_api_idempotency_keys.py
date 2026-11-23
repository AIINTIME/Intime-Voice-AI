"""api idempotency keys for POST /api/v1/calls

Revision ID: f3d7b1a9c582
Revises: e7a2c9d4b861
Create Date: 2026-11-17 10:00:00.000000

New table only (additive): code that does not know about it keeps working.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f3d7b1a9c582'
down_revision: Union[str, None] = 'e7a2c9d4b861'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'api_idempotency_keys',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('api_key_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('idem_key', sa.String(), nullable=False),
        sa.Column('request_hash', sa.String(), nullable=False),
        sa.Column('status_code', sa.Integer(), nullable=True),
        sa.Column('response', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['api_key_id'], ['api_keys.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('api_key_id', 'idem_key', name='uq_api_idempotency_key_per_api_key'),
    )
    op.create_index('ix_api_idempotency_keys_api_key_id', 'api_idempotency_keys', ['api_key_id'])


def downgrade() -> None:
    op.drop_index('ix_api_idempotency_keys_api_key_id', table_name='api_idempotency_keys')
    op.drop_table('api_idempotency_keys')
