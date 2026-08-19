"""Shared vector-similarity search over a KnowledgeCollection's chunks — used by both the
HTTP retrieval endpoint (app/routers/knowledge.py) and the live-call conversation loop
(app/services/conversation_turn.py), so there's exactly one implementation of "search this
collection" instead of two that can drift apart.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.knowledge import KnowledgeChunk, KnowledgeDocument
from app.services.embeddings import embed_query


def search_collection(db: Session, collection_id: uuid.UUID, query: str, top_k: int = 5) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query or
    a collection with no indexed chunks."""
    if not query.strip():
        return []

    query_embedding = embed_query(query)

    distance = KnowledgeChunk.embedding.cosine_distance(query_embedding)
    stmt = (
        select(KnowledgeChunk, KnowledgeDocument, distance.label("distance"))
        .join(KnowledgeDocument, KnowledgeChunk.document_id == KnowledgeDocument.id)
        .where(KnowledgeDocument.collection_id == collection_id)
        .where(KnowledgeChunk.embedding.isnot(None))
        .order_by(distance)
        .limit(top_k)
    )
    rows = db.execute(stmt).all()

    return [
        {
            "id": chunk.id,
            "text": chunk.content,
            "source": f"{doc.filename} · p.{chunk.page}" if chunk.page else doc.filename,
            "score": max(0.0, 1 - dist),
        }
        for chunk, doc, dist in rows
    ]
