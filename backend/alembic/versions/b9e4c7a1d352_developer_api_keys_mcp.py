"""Developers section: API keys, API/MCP audit log, developer settings

  * api_keys          — keys for the public /api/v1 API. Only a SHA-256 hash of the key is stored (plus a
                        short visible prefix); the full key is shown once at creation and can't be recovered.
  * api_audit_log     — one row per authenticated public-API request / MCP tool call. Powers "Last used",
                        the MCP "connected clients" list and the Audit Logs page.
  * developer_settings — small key/value store (MCP token hash, which MCP tool groups are enabled).

Revision ID: b9e4c7a1d352
Revises: a1d7f3b9c254
Create Date: 2026-11-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'b9e4c7a1d352'
down_revision: Union[str, None] = 'a1d7f3b9c254'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'api_keys',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('key_prefix', sa.String(), nullable=False),
        sa.Column('key_hash', sa.String(), nullable=False),
        sa.Column('scopes', sa.JSON(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('uq_api_keys_key_hash', 'api_keys', ['key_hash'], unique=True)

    op.create_table(
        'api_audit_log',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('ts', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('actor_type', sa.String(), nullable=False),  # "api_key" | "mcp"
        sa.Column('actor_id', sa.String(), nullable=True),
        sa.Column('actor_label', sa.String(), nullable=False),
        sa.Column('action', sa.String(), nullable=False),  # "GET /api/v1/calls" or an MCP tool name
        sa.Column('status', sa.String(), server_default='ok', nullable=False),  # ok | denied | error
        sa.Column('detail', sa.String(), nullable=True),
        sa.Column('ip', sa.String(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_api_audit_log_ts', 'api_audit_log', ['ts'])
    op.create_index('ix_api_audit_log_actor', 'api_audit_log', ['actor_type', 'ts'])

    op.create_table(
        'developer_settings',
        sa.Column('key', sa.String(), nullable=False),
        sa.Column('value', sa.JSON(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('key'),
    )


def downgrade() -> None:
    op.drop_table('developer_settings')
    op.drop_index('ix_api_audit_log_actor', table_name='api_audit_log')
    op.drop_index('ix_api_audit_log_ts', table_name='api_audit_log')
    op.drop_table('api_audit_log')
    op.drop_index('uq_api_keys_key_hash', table_name='api_keys')
    op.drop_table('api_keys')
