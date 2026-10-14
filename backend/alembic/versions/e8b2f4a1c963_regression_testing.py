"""add regression_scenarios, regression_runs, regression_run_results (real Regression Tests)

Replaces the previous mock-only "Regression Tests" screen: scenarios are now real, reusable test
cases built from real Call transcripts, and running them for real replays the saved caller input
through the same engine behind the Test Agent's text-chat tab, then grades the fresh reply with
an LLM judge — see app/services/regression_testing.py.

Revision ID: e8b2f4a1c963
Revises: d7f3a9c2e851
Create Date: 2026-10-14 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'e8b2f4a1c963'
down_revision: Union[str, None] = 'd7f3a9c2e851'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'regression_scenarios',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('agent_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('caller_input', sa.Text(), nullable=False),
        sa.Column('expected_outcome', sa.Text(), nullable=False),
        sa.Column('source_call_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('last_result', sa.String(), nullable=True),
        sa.Column('last_actual_reply', sa.Text(), nullable=True),
        sa.Column('last_reason', sa.Text(), nullable=True),
        sa.Column('last_run_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(['agent_id'], ['agents.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['source_call_id'], ['calls.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_regression_scenarios_agent_id', 'regression_scenarios', ['agent_id'])

    op.create_table(
        'regression_runs',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('agent_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('version_tested', sa.Integer(), nullable=True),
        sa.Column('triggered_by', sa.String(), server_default='Manual', nullable=False),
        sa.Column('pass_count', sa.Integer(), nullable=False),
        sa.Column('fail_count', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(['agent_id'], ['agents.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_regression_runs_agent_id', 'regression_runs', ['agent_id'])

    op.create_table(
        'regression_run_results',
        sa.Column('id', postgresql.UUID(as_uuid=True), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('run_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('scenario_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('scenario_name_snapshot', sa.String(), nullable=False),
        sa.Column('result', sa.String(), nullable=False),
        sa.Column('actual_reply', sa.Text(), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(['run_id'], ['regression_runs.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['scenario_id'], ['regression_scenarios.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_regression_run_results_run_id', 'regression_run_results', ['run_id'])


def downgrade() -> None:
    op.drop_index('ix_regression_run_results_run_id', table_name='regression_run_results')
    op.drop_table('regression_run_results')
    op.drop_index('ix_regression_runs_agent_id', table_name='regression_runs')
    op.drop_table('regression_runs')
    op.drop_index('ix_regression_scenarios_agent_id', table_name='regression_scenarios')
    op.drop_table('regression_scenarios')
