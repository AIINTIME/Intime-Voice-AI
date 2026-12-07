"""H19: agents.guard_mode and tools.requires_confirmation

Revision ID: b3f7c1d9a642
Revises: e5a1c8d2f937
Create Date: 2026-11-27 16:00:00.000000

Two additive columns with defaults, so code that does not know about them keeps working:
  agents.guard_mode            'off' for every agent, so no agent changes behaviour until engineering sets shadow or on.
  tools.requires_confirmation  true by default (a tool is assumed to change something real). GET tools are lookups, so the
                               backfill below sets them to false. POST, PUT, PATCH and DELETE stay true.
The flag does nothing until an agent's guard_mode is shadow or on. Review the backfill on real tool rows before turning the
guard on: a harmless POST lookup (a pincode search, say) should be set to false by hand.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b3f7c1d9a642'
down_revision: Union[str, None] = 'e5a1c8d2f937'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('agents', sa.Column('guard_mode', sa.String(), server_default='off', nullable=False))
    op.add_column('tools', sa.Column('requires_confirmation', sa.Boolean(), server_default=sa.true(), nullable=False))
    op.execute("UPDATE tools SET requires_confirmation = false WHERE upper(http_method) = 'GET'")


def downgrade() -> None:
    op.drop_column('tools', 'requires_confirmation')
    op.drop_column('agents', 'guard_mode')
