"""kb_revision: a change counter on every Knowledge Base collection, for the search cache

Revision ID: r6f0b8d4e357
Revises: q5e9a7c3b246
Create Date: 2026-12-21

Adds knowledge_bases.kb_revision (big integer, not null). It means "the content of this collection changed". The app raises it
whenever a document is uploaded or deleted and whenever a collection is deleted, restored or purged, and the Knowledge Base search
cache (app/kbcache/) puts it in every cache key, so an entry saved before a change is never read after it.

The value starts from the clock in milliseconds (extract(epoch from now()) * 1000), for existing rows here and for new rows by the
column default, and only ever moves forward. It never restarts at 0, so a collection that is recreated or restored with an old id
cannot match an entry saved under an older number.

Additive. Nothing is removed or rewritten. Rollback: `alembic downgrade -1` drops the column; the cache then stays off.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "r6f0b8d4e357"
down_revision: Union[str, None] = "q5e9a7c3b246"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "knowledge_bases",
        sa.Column(
            "kb_revision",
            sa.BigInteger(),
            nullable=False,
            server_default=sa.text("(extract(epoch from now()) * 1000)::bigint"),
        ),
    )


def downgrade() -> None:
    op.drop_column("knowledge_bases", "kb_revision")
