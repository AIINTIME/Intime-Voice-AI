"""knowledge_bases: recycle bin (two-layer soft delete)

Deleting a collection from the Knowledge Base page no longer removes the row. `deleted_at` moves it
into the recycle bin (the user can still see it there and restore it). `purged_at` is set when the
user deletes it again from the recycle bin — the row, its documents and its Pinecone vectors are
still kept, only hidden from the user, so a future Super Admin screen can still restore it for them.
That restore screen is out of scope here; this migration only adds the two columns.

Revision ID: k3f8a2c9d716
Revises: y9f5b1d3e847
Create Date: 2026-12-07 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'k3f8a2c9d716'
down_revision: Union[str, None] = 'y9f5b1d3e847'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('knowledge_bases', sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('knowledge_bases', sa.Column('purged_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('knowledge_bases', 'purged_at')
    op.drop_column('knowledge_bases', 'deleted_at')
