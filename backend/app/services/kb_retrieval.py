"""Shared Knowledge Base search — used by both the HTTP retrieval endpoint
(app/routers/knowledge.py) and the live-call pipeline (app/livekit/agent_session.py,
app/services/prompt_context.py), so there's exactly one implementation of "search the knowledge
base" instead of two that can drift apart. `search_request` also accepts explicit
structured JSON while keeping `search_collection`'s plain string signature.

Backed by Pinecone (see app/services/vector_store.py), not pgvector. Each collection has its own
Pinecone namespace (str(collection_id)) so one collection's documents are never returned for a
search scoped to a different collection — `db` is kept in the signature for callers that pass a
session along even though this function itself has no DB query of its own to make.
"""

import json
import logging
import re
import uuid

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.services import vector_store

logger = logging.getLogger(__name__)
_LEADING_ZERO_ID = re.compile(r"(?<![\w.,+\-])0[0-9]{4,}(?!\w|[.,][0-9])")


def identifier_candidate(query: str) -> str | None:
    if not settings.kb_structured_enabled:
        return None
    identifiers = set(_LEADING_ZERO_ID.findall(query))
    return identifiers.pop() if len(identifiers) == 1 else None


def exact_identifier_context(identifier: str, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID | None) -> str | None:
    """Ground a plain question in one unique leading-zero identifier match."""
    if tenant_id is None or not collection_ids:
        return None
    from app.services.structured_retrieval import unique_identifier_record

    try:
        with SessionLocal() as db:
            record = unique_identifier_record(db, collection_ids, tenant_id, identifier)
            logger.info("KB_IDENTIFIER_LOOKUP backend=postgresql outcome=%s", "matched" if record else "no_unique_match")
            if record:
                return f"Exact identifier match from the knowledge base: {record.text}"
    except SQLAlchemyError as exc:
        logger.warning("KB_IDENTIFIER_LOOKUP backend=postgresql outcome=error error_type=%s", type(exc).__name__)
    return None


def search_collection(
    db: Session, collection_id: uuid.UUID, query: str, top_k: int = 5, tenant_id: uuid.UUID | None = None
) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query or
    if Pinecone has no indexed data in this collection's namespace. `tenant_id` selects the tenant's own
    Pinecone index when it chose one (Settings > Database Setup); None means the platform index."""
    return vector_store.search(query, top_k=top_k, namespace=str(collection_id), tenant_id=tenant_id)


def parse_structured_request(raw: str) -> dict | None:
    """Only a JSON object with an explicit structured/combined mode is special.

    Ordinary text, including other JSON-looking text, keeps semantic behaviour.
    A malformed request that announces a structured mode is rejected, never
    embedded as ordinary text.
    """
    text = raw.strip()
    if not text.startswith("{"):
        return None
    try:
        payload = json.loads(text)
    except ValueError as exc:
        if '"mode"' in text and any(mode in text for mode in ('"structured"', '"combined"')):
            from app.services.structured_retrieval import InvalidFilter
            raise InvalidFilter("Invalid structured JSON request.") from exc
        return None
    if not isinstance(payload, dict) or payload.get("mode") not in ("structured", "combined"):
        return None
    if not isinstance(payload.get("filters"), dict):
        from app.services.structured_retrieval import InvalidFilter
        raise InvalidFilter("Structured requests require a filters object.")
    return payload


def search_request(db: Session, collection_ids: list[uuid.UUID], tenant_id: uuid.UUID,
                   request: str | dict, top_k: int = 5) -> list[dict]:
    """Shared plain-string and structured-JSON entry point for tools and tests."""
    from app.services import structured_retrieval

    payload = parse_structured_request(request) if isinstance(request, str) else request
    if payload is None:
        if not isinstance(request, str):
            raise structured_retrieval.InvalidFilter("Invalid knowledge base request.")
        results = [hit for collection_id in collection_ids for hit in search_collection(
            db, collection_id, request, top_k=top_k, tenant_id=tenant_id
        )]
        results = sorted(results, key=lambda hit: hit.get("score", 0), reverse=True)[:top_k]
        logger.info("KB_REQUEST_RESULT mode=semantic backend=pinecone matches=%d", len(results))
        return results
    if not isinstance(payload, dict) or payload.get("mode") not in ("structured", "combined") or not isinstance(payload.get("filters"), dict):
        raise structured_retrieval.InvalidFilter("Invalid structured knowledge base request.")
    limit = payload.get("topK", top_k)
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 100:
        raise structured_retrieval.InvalidFilter("topK must be between 1 and 100.")
    if payload["mode"] == "structured":
        results = structured_retrieval.exact(db, collection_ids, tenant_id, payload["filters"], top_k=limit)
        logger.info("KB_REQUEST_RESULT mode=structured backend=postgresql matches=%d", len(results))
        return results
    query = payload.get("query") or ""
    if not isinstance(query, str):
        raise structured_retrieval.InvalidFilter("Combined retrieval query must be text.")
    results = structured_retrieval.combined(db, collection_ids, tenant_id, payload["filters"], query, top_k=limit)
    backend = "postgresql+pinecone" if results and results[0]["score_type"] == "semantic" else "postgresql"
    logger.info("KB_REQUEST_RESULT mode=combined backend=%s matches=%d", backend, len(results))
    return results
