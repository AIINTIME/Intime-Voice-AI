"""drop knowledge_chunks (chunks now live only in Pinecone)

The table stopped holding chunk content/embeddings in e1f4a9c2b8d3 and survived only as an
id ledger mapping Pinecone record ids back to their document. Chunk ids are now derived from the
document instead (`{document_id}#{chunk_index}` — see routers/knowledge.py::_chunk_id_prefix), so
a document's chunks can be listed and deleted by id prefix and the ledger has no remaining job.

Note the downgrade recreates the table's *shape* but not its contents — the id ledger for
already-uploaded documents cannot be reconstructed, since the ids it held were random UUIDs. If
you need to roll back with working deletes for pre-existing documents, re-upload them afterwards.

Revision ID: a7e2d4f9c153
Revises: e1f4a9c2b8d3
Create Date: 2026-08-27

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector

revision: str = 'a7e2d4f9c153'
down_revision: Union[str, None] = 'e1f4a9c2b8d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table('knowledge_chunks')


def downgrade() -> None:
    op.create_table(
        'knowledge_chunks',
        sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('document_id', sa.UUID(), nullable=False),
        sa.Column('content', sa.String(), nullable=True),
        sa.Column('page', sa.Integer(), nullable=True),
        sa.Column('embedding', Vector(1536), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['document_id'], ['knowledge_documents.id'], ),
        sa.PrimaryKeyConstraint('id'),
    )
