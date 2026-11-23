"""user consents (business-user agreement)

Revision ID: c3a9f1d7b246
Revises: 0040e4f0bf9a
Create Date: 2026-11-07 14:20:00.000000

Append-only history of the "Corporate / Business User Consent & Declaration": a row each time someone accepts it
or withdraws it. The newest row per user is their current state.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'c3a9f1d7b246'
down_revision: Union[str, None] = '0040e4f0bf9a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'user_consents',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('version', sa.String(), nullable=False),
        sa.Column('action', sa.String(), nullable=False),
        sa.Column('organisation_name', sa.String(), nullable=True),
        sa.Column('designation', sa.String(), nullable=True),
        sa.Column('email', sa.String(), nullable=False),
        sa.Column('ip', sa.String(), nullable=True),
        sa.Column('user_agent', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.CheckConstraint("action in ('accepted', 'withdrawn')", name='ck_user_consents_action'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_user_consents_user_created', 'user_consents', ['user_id', 'created_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_user_consents_user_created', table_name='user_consents')
    op.drop_table('user_consents')
