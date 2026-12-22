"""agent enhancements: per agent switches for pause and resume, acknowledgements, recovery after an interruption, and the knowledge base guard

Revision ID: s7a1c9e5d468
Revises: r6f0b8d4e357
Create Date: 2026-12-22

Adds five columns to agents, shown in the "Enhancements" section of the Advanced Settings tab:
  pause_resume_enabled           boolean, default false: "wait" stops the agent with one short line, "go ahead" resumes
  acks_enabled                   boolean, default false: small "hmm" / "achha" while the caller talks (needs AUDIO_CACHE_ENABLED)
  interruption_recovery_enabled  boolean, default false: after a cut-in, answer first and then offer to continue
  kb_min_score                   double precision, default 0 (off): Knowledge Base chunks scoring below this are ignored
  kb_no_match_rule_enabled       boolean, default false: when a search finds nothing, tell the agent not to guess

Additive. Every existing agent gets the defaults, so nothing changes for it until someone ticks a box. Nothing is removed or rewritten.
Rollback: `alembic downgrade -1` drops the five columns (the saved choices are lost; the behaviours go back to off).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "s7a1c9e5d468"
down_revision: Union[str, None] = "r6f0b8d4e357"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    for name in ("pause_resume_enabled", "acks_enabled", "interruption_recovery_enabled", "kb_no_match_rule_enabled"):
        op.add_column("agents", sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.add_column("agents", sa.Column("kb_min_score", sa.Float(), nullable=False, server_default=sa.text("0")))


def downgrade() -> None:
    for name in ("kb_min_score", "kb_no_match_rule_enabled", "interruption_recovery_enabled", "acks_enabled", "pause_resume_enabled"):
        op.drop_column("agents", name)
