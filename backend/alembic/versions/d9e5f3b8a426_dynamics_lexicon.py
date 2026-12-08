"""H17 dynamics_lexicon: per-tenant, versioned pronunciation lexicon

Revision ID: d9e5f3b8a426
Revises: c8d4e2a7f315
Create Date: 2026-12-01 10:00:00.000000

New table only (additive): code that does not know about it keeps working. No row for a tenant means no lexicon (nothing changes).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'd9e5f3b8a426'
down_revision: Union[str, None] = 'c8d4e2a7f315'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'dynamics_lexicon',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('tenant_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('version', sa.String(), nullable=False),
        sa.Column('entries', sa.JSON(), server_default='{}', nullable=False),
        sa.Column('active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('tenant_id', 'version', name='uq_dynamics_lexicon_tenant_version'),
    )
    op.create_index('ix_dynamics_lexicon_tenant_id', 'dynamics_lexicon', ['tenant_id'])
    op.create_index('ix_dynamics_lexicon_tenant_active', 'dynamics_lexicon', ['tenant_id', 'active'])


def downgrade() -> None:
    op.drop_index('ix_dynamics_lexicon_tenant_active', table_name='dynamics_lexicon')
    op.drop_index('ix_dynamics_lexicon_tenant_id', table_name='dynamics_lexicon')
    op.drop_table('dynamics_lexicon')
