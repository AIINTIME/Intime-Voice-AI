"""Shared Knowledge Base search — used by both the HTTP retrieval endpoint
(app/routers/knowledge.py) and the live-call pipeline (app/livekit/agent_session.py,
app/services/prompt_context.py), so there's exactly one implementation of "search the knowledge
base" instead of two that can drift apart.

Backed by Pinecone (see app/services/vector_store.py), not pgvector. Each collection has its own
Pinecone namespace (str(collection_id)) so one collection's documents are never returned for a
search scoped to a different collection — `db` is kept in the signature for callers that pass a
session along even though this function itself has no DB query of its own to make.
"""

import uuid

from sqlalchemy.orm import Session

from app.services import vector_store


def search_collection(
    db: Session, collection_id: uuid.UUID, query: str, top_k: int = 5, tenant_id: uuid.UUID | None = None
) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query or
    if Pinecone has no indexed data in this collection's namespace. `tenant_id` selects the tenant's own
    Pinecone index when it chose one (Settings > Database Setup); None means the platform index."""
    return vector_store.search(query, top_k=top_k, namespace=str(collection_id), tenant_id=tenant_id)
