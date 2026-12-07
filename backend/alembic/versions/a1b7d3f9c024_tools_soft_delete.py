"""tools: soft delete (deleted_at, removed_at). A tool is never deleted from the database.

Active tool:            deleted_at NULL and removed_at NULL
In Deleted tools view:  deleted_at set, removed_at NULL (its company can restore it)
Removed:                removed_at set (hidden everywhere in the tenant application; only the Super Admin application gives it back
                        by clearing removed_at and deleted_at)

Both columns are nullable and have no default, so existing rows stay Active and the previous code keeps working.

Rollback: `alembic downgrade -1` drops both columns. A tool that was in Deleted tools or Removed would then look Active again:
have the Super Admin handle those rows first.

Revision ID: a1b7d3f9c024
Revises: x8e4a0c2d596f
Create Date: 2026-12-07 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a1b7d3f9c024"
down_revision: Union[str, None] = "x8e4a0c2d596f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# IF NOT EXISTS / IF EXISTS: the two columns may already have been added by hand on a database whose alembic_version could not be
# stamped (the shared develop database), so running this file later must not fail on them.
def upgrade() -> None:
    op.execute("ALTER TABLE tools ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL")
    op.execute("ALTER TABLE tools ADD COLUMN IF NOT EXISTS removed_at timestamptz NULL")


def downgrade() -> None:
    op.execute("ALTER TABLE tools DROP COLUMN IF EXISTS removed_at")
    op.execute("ALTER TABLE tools DROP COLUMN IF EXISTS deleted_at")
