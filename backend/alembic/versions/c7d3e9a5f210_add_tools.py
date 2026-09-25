"""add tools table and agents.tool_configs

Revision ID: c7d3e9a5f210
Revises: a2c9e6f1d834
Create Date: 2026-09-25 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c7d3e9a5f210'
down_revision: Union[str, None] = 'a2c9e6f1d834'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'tools',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('description', sa.String(), nullable=False),
        sa.Column('http_method', sa.String(), server_default='POST', nullable=False),
        sa.Column('url', sa.String(), nullable=False),
        sa.Column('headers', sa.JSON(), nullable=True),
        sa.Column('parameters', sa.JSON(), nullable=True),
        sa.Column('timeout_ms', sa.Integer(), server_default='10000', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.add_column('agents', sa.Column('tool_configs', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('agents', 'tool_configs')
    op.drop_table('tools')
