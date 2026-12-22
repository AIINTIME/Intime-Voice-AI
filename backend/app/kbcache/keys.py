"""Cache keys for the Knowledge Base search cache.

One key says exactly what a cached result is for: the company (tenant), the agent's collections together with each collection's
revision, the storage mode, how many chunks were asked for, and the question after clean-up. Change any of those and the key
changes, so a result saved for one situation is never read for another.

Pure functions, no I/O.
"""

from __future__ import annotations

import hashlib
import uuid

from app.config import settings
from app.livekit import kb_gate

KEY_VERSION = "v1"


def normalise_query(text: str | None) -> str:
    """The question as the cache sees it: Unicode normalised, lower case, punctuation dropped, spaces collapsed (the same
    clean-up the speculative search already uses). Digits, words and negations are kept as spoken."""
    return kb_gate.normalize(text or "")


def scope_is_agent() -> bool:
    return (settings.voice_cache_scope or "").strip().lower() == "agent"


def digest(
    *,
    tenant_id: uuid.UUID,
    collection_ids,
    revisions: dict[str, int],
    top_k: int,
    query_norm: str,
    mode: str,
    agent_id: uuid.UUID | None,
    variant: str = "",
) -> str:
    """Hex digest for one lookup. `revisions` maps str(collection_id) to its kb_revision and must hold every id."""
    ids = sorted(str(c) for c in collection_ids)
    collections = ",".join(f"{c}@{revisions[c]}" for c in ids)
    agent_part = str(agent_id) if scope_is_agent() else "-"
    parts = [KEY_VERSION, mode, str(tenant_id), collections, str(top_k), agent_part, query_norm]
    if variant:  # a setting that changes what is stored (the agent's minimum match score); empty keeps every existing key as it was
        parts.insert(6, "var=" + variant)
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()


def redis_key(tenant_id: uuid.UUID, key_digest: str) -> str:
    return f"kbr:{tenant_id}:{key_digest}"


def tenant_index_key(tenant_id: uuid.UUID) -> str:
    """The set that lists this tenant's cache keys, so they can be deleted together (a storage switch)."""
    return f"kbr-idx:{tenant_id}"


def revision_key(collection_id) -> str:
    return f"kbrev:{collection_id}"


def query_hash(text: str | None) -> str:
    """Short hash of the cleaned question for log lines. The question itself is never logged."""
    return hashlib.sha256(normalise_query(text).encode("utf-8")).hexdigest()[:8]
