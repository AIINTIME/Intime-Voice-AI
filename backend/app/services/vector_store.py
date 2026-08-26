"""Knowledge Base retrieval backed by Pinecone's integrated-embedding index — Pinecone computes
the query embedding itself server-side (the model configured on the index, e.g.
multilingual-e5-large), so this module only ever sends/receives text and metadata, never raw
vectors. Ingestion is still manual (via the Pinecone console) as of this writing — this only
covers the retrieval side. See app/services/kb_retrieval.py for the caller.

API verified directly against the installed `pinecone` package (v9.1.0) source, not assumed from
docs: `Index.search(namespace=, top_k=, inputs={"text": ...}, fields=[...])` returns a
`SearchRecordsResponse` whose hits are at `response.result.hits`, each a `Hit` with `.id`,
`.score`, `.fields` (dict).
"""

import logging

from pinecone import Pinecone

from app.config import settings
from app.providers.errors import ProviderNotConfigured

logger = logging.getLogger("vector_store")

_client: Pinecone | None = None
_index = None


def _get_index():
    global _client, _index
    if not settings.pinecone_api_key or not settings.pinecone_index_host:
        raise ProviderNotConfigured("pinecone")
    if _index is None:
        _client = Pinecone(api_key=settings.pinecone_api_key)
        _index = _client.Index(host=settings.pinecone_index_host)
    return _index


# Pinecone's per-request limit for text-based upserts (integrated-embedding indexes) — larger
# batches are rejected, since each record has to be embedded server-side before it's stored.
_UPSERT_BATCH_SIZE = 96


def upsert(records: list[dict], namespace: str | None = None) -> None:
    """Each record must have an `_id` plus a `text` field (and any extra metadata fields, e.g.
    `source`, `chunk_index`) — Pinecone embeds `text` server-side. Batches into groups of
    `_UPSERT_BATCH_SIZE` automatically."""
    if not records:
        return
    index = _get_index()
    ns = namespace or settings.pinecone_namespace
    for i in range(0, len(records), _UPSERT_BATCH_SIZE):
        index.upsert_records(namespace=ns, records=records[i : i + _UPSERT_BATCH_SIZE])


def delete(ids: list[str], namespace: str | None = None) -> None:
    if not ids:
        return
    index = _get_index()
    index.delete(ids=ids, namespace=namespace or settings.pinecone_namespace)


def search(query: str, top_k: int, namespace: str | None = None) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query."""
    if not query.strip():
        return []

    index = _get_index()
    response = index.search(
        namespace=namespace or settings.pinecone_namespace,
        top_k=top_k,
        inputs={"text": query},
        fields=["text", "source"],
    )
    return [
        {
            "id": hit.id,
            "text": hit.fields.get("text", ""),
            "source": hit.fields.get("source", ""),
            "score": hit.score,
        }
        for hit in response.result.hits
    ]
