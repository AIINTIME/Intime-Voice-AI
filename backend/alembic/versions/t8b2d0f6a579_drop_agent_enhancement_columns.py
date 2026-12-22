"""drop the five agent enhancement columns added by s7a1c9e5d468

Revision ID: t8b2d0f6a579
Revises: s7a1c9e5d468
Create Date: 2026-12-22

Removes the five columns that s7a1c9e5d468 added to agents. The options they switched on were not proven in a real call and are gone from
the screen and the code:
  pause_resume_enabled, acks_enabled, interruption_recovery_enabled, kb_min_score, kb_no_match_rule_enabled

A forward migration (not a downgrade of s7a1c9e5d468), so the revision chain shared with the Super Admin app stays intact.
Data lost: the saved choices of those five options (every agent except test agents had the defaults: false / 0).
Rollback: `alembic downgrade -1` adds the five columns back with their old defaults (false / 0). The saved choices are not restored.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "t8b2d0f6a579"
down_revision: Union[str, None] = "s7a1c9e5d468"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_BOOLEANS = ("pause_resume_enabled", "acks_enabled", "interruption_recovery_enabled", "kb_no_match_rule_enabled")


def upgrade() -> None:
    for name in ("kb_min_score", "kb_no_match_rule_enabled", "interruption_recovery_enabled", "acks_enabled", "pause_resume_enabled"):
        op.drop_column("agents", name)


def downgrade() -> None:
    for name in _BOOLEANS:
        op.add_column("agents", sa.Column(name, sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.add_column("agents", sa.Column("kb_min_score", sa.Float(), nullable=False, server_default=sa.text("0")))
