"""Named MCP connections: each has its own token hash and allowed tool groups.

Replaces the single global token / global group switches kept in developer_settings. If a global token
already exists it is carried over as a connection named "Default connection" (same token, same enabled
groups), so existing clients keep working.

Revision ID: c4f8a2d6e913
Revises: b9e4c7a1d352
Create Date: 2026-11-02 12:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c4f8a2d6e913'
down_revision: Union[str, None] = 'b9e4c7a1d352'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_KEYS = ('mcp_enabled_groups', 'mcp_token_hash', 'mcp_token_prefix', 'mcp_rotated_at')


def upgrade() -> None:
    op.create_table(
        'mcp_connections',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('token_prefix', sa.String(), nullable=False),
        sa.Column('token_hash', sa.String(), nullable=False),
        sa.Column('groups', sa.JSON(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('rotated_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('uq_mcp_connections_token_hash', 'mcp_connections', ['token_hash'], unique=True)

    # Carry the existing single token + its enabled groups over as the first connection.
    bind = op.get_bind()
    rows = {r[0]: r[1] for r in bind.execute(sa.text("SELECT key, value FROM developer_settings WHERE key = ANY(:k)"), {"k": list(OLD_KEYS)})}
    token_hash = rows.get('mcp_token_hash')
    if token_hash:
        if isinstance(token_hash, str) and token_hash.startswith('"'):
            token_hash = json.loads(token_hash)
        groups = rows.get('mcp_enabled_groups') or []
        if isinstance(groups, str):
            groups = json.loads(groups)
        prefix = rows.get('mcp_token_prefix') or 'vops_mcp_'
        bind.execute(
            sa.text(
                "INSERT INTO mcp_connections (name, token_prefix, token_hash, groups, created_by) "
                "VALUES ('Default connection', :p, :h, CAST(:g AS json), 'Admin')"
            ),
            {"p": prefix, "h": token_hash, "g": json.dumps(list(groups))},
        )
    bind.execute(sa.text("DELETE FROM developer_settings WHERE key = ANY(:k)"), {"k": list(OLD_KEYS)})


def downgrade() -> None:
    op.drop_index('uq_mcp_connections_token_hash', table_name='mcp_connections')
    op.drop_table('mcp_connections')
