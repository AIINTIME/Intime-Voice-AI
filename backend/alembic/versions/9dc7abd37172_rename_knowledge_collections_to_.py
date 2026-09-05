"""rename knowledge_collections to knowledge_bases

Revision ID: 9dc7abd37172
Revises: 284517137ffb
Create Date: 2026-09-05 18:06:29.712347

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9dc7abd37172'
down_revision: Union[str, None] = '284517137ffb'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.rename_table('knowledge_collections', 'knowledge_bases')
    op.rename_table('agent_knowledge_collections', 'agent_knowledge_bases')

    # Postgres doesn't rename constraints/indexes along with the table, so tidy those up too.
    op.execute("ALTER INDEX ix_knowledge_collections_client RENAME TO ix_knowledge_bases_client")
    op.execute("ALTER TABLE knowledge_bases RENAME CONSTRAINT knowledge_collections_pkey TO knowledge_bases_pkey")
    op.execute(
        "ALTER TABLE agent_knowledge_bases RENAME CONSTRAINT agent_knowledge_collections_pkey "
        "TO agent_knowledge_bases_pkey"
    )
    op.execute(
        "ALTER TABLE agent_knowledge_bases RENAME CONSTRAINT agent_knowledge_collections_agent_id_fkey "
        "TO agent_knowledge_bases_agent_id_fkey"
    )
    op.execute(
        "ALTER TABLE agent_knowledge_bases RENAME CONSTRAINT agent_knowledge_collections_collection_id_fkey "
        "TO agent_knowledge_bases_collection_id_fkey"
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE agent_knowledge_bases RENAME CONSTRAINT agent_knowledge_bases_collection_id_fkey "
        "TO agent_knowledge_collections_collection_id_fkey"
    )
    op.execute(
        "ALTER TABLE agent_knowledge_bases RENAME CONSTRAINT agent_knowledge_bases_agent_id_fkey "
        "TO agent_knowledge_collections_agent_id_fkey"
    )
    op.execute(
        "ALTER TABLE agent_knowledge_bases RENAME CONSTRAINT agent_knowledge_bases_pkey "
        "TO agent_knowledge_collections_pkey"
    )
    op.execute("ALTER TABLE knowledge_bases RENAME CONSTRAINT knowledge_bases_pkey TO knowledge_collections_pkey")
    op.execute("ALTER INDEX ix_knowledge_bases_client RENAME TO ix_knowledge_collections_client")

    op.rename_table('agent_knowledge_bases', 'agent_knowledge_collections')
    op.rename_table('knowledge_bases', 'knowledge_collections')
