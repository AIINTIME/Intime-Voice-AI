"""Shared Knowledge Base search — used by both the HTTP retrieval endpoint
(app/routers/knowledge.py) and the live-call pipeline (app/livekit/agent_session.py,
app/services/prompt_context.py), so there's exactly one implementation of "search the knowledge
base" instead of two that can drift apart.

Backed by Pinecone (see app/services/vector_store.py), not pgvector — `db`/`collection_id` are
kept in the signature for compatibility with existing callers but are currently unused: ingestion
is still manual (via the Pinecone console) and everything lives in one flat namespace rather than
one per collection. Once our own ingestion pipeline also writes to Pinecone, this should scope
the search to collection_id's namespace instead of the single shared one.
"""

import uuid

from sqlalchemy.orm import Session

from app.services import vector_store


def search_collection(db: Session, collection_id: uuid.UUID, query: str, top_k: int = 5) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query or
    if Pinecone has no indexed data."""
    return vector_store.search(query, top_k=top_k)
