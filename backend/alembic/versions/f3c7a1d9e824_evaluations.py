"""add evaluators table, calls.evaluation_result, real agents.default_evaluator_id FK

Replaces the previous mock-only "Evaluations" dashboards (Quality & Analysis, Compliance &
Audit, Audit Logs — none of which was a real quality-rubric concept) with a real Evaluator
entity: a named list of pass/fail criteria, attached to an agent, used to grade real calls
automatically after they end — see app/services/evaluation.py.

`agents.default_evaluator_id` was a plain, never-populated string placeholder (confirmed: no UI
ever wrote to it) — dropped and recreated as a real UUID FK rather than cast in place, since
there is no real data to migrate.

Revision ID: f3c7a1d9e824
Revises: e8b2f4a1c963
Create Date: 2026-10-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'f3c7a1d9e824'
down_revision: Union[str, None] = 'e8b2f4a1c963'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'evaluators',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('criteria', sa.JSON(), server_default='[]', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )

    op.drop_column('agents', 'default_evaluator_id')
    op.add_column('agents', sa.Column('default_evaluator_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        'fk_agents_default_evaluator_id', 'agents', 'evaluators', ['default_evaluator_id'], ['id'], ondelete='SET NULL'
    )

    op.add_column('calls', sa.Column('evaluation_result', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('calls', 'evaluation_result')

    op.drop_constraint('fk_agents_default_evaluator_id', 'agents', type_='foreignkey')
    op.drop_column('agents', 'default_evaluator_id')
    op.add_column('agents', sa.Column('default_evaluator_id', sa.String(), nullable=True))

    op.drop_table('evaluators')
