"""Knowledge Base retrieval backed by a plain (non-integrated-embedding) Pinecone index — the
Pinecone index in use here has no embedding model attached, so this module computes embeddings
itself via OpenAI (see app/services/embeddings.py) and upserts/queries raw vectors through
Pinecone's vectors API, rather than the text-based records API (which requires an index created
with Pinecone-hosted integrated embedding, which this one is not).

API verified directly against the installed `pinecone` package (v9.1.0) source, not assumed from
docs: `Index.upsert(namespace=, vectors=[{"id","values","metadata"}, ...])` and
`Index.query(namespace=, top_k=, vector=[...], include_metadata=True)` returns a `QueryResponse`
whose matches are at `response.matches`, each a `ScoredVector` with `.id`, `.score`, `.metadata`
(dict, populated only when `include_metadata=True`).
"""

import logging

from pinecone import Pinecone

from app.config import settings
from app.providers.errors import ProviderNotConfigured
from app.services.embeddings import embed_query, embed_texts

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


# Conservative per-request cap for raw-vector upserts (keeps each request comfortably under
# Pinecone's request-size limit given ~1024 floats + text metadata per vector).
_UPSERT_BATCH_SIZE = 96


def upsert(records: list[dict], namespace: str | None = None) -> None:
    """Each record must have an `_id` plus a `text` field (and any extra metadata fields, e.g.
    `source`, `chunk_index`) — `text` is embedded here via OpenAI before being sent to Pinecone as
    a vector, since this index has no server-side embedding model. Batches into groups of
    `_UPSERT_BATCH_SIZE` automatically."""
    if not records:
        return
    index = _get_index()
    ns = namespace or settings.pinecone_namespace
    texts = [r["text"] for r in records]
    embedded = embed_texts(texts)
    vectors = [
        {"id": r["_id"], "values": values, "metadata": {k: v for k, v in r.items() if k != "_id"}}
        for r, values in zip(records, embedded)
    ]
    for i in range(0, len(vectors), _UPSERT_BATCH_SIZE):
        index.upsert(namespace=ns, vectors=vectors[i : i + _UPSERT_BATCH_SIZE])


# Pinecone caps a delete-by-id request at 1000 ids.
_DELETE_BATCH_SIZE = 1000


def delete(ids: list[str], namespace: str | None = None) -> None:
    if not ids:
        return
    index = _get_index()
    ns = namespace or settings.pinecone_namespace
    for i in range(0, len(ids), _DELETE_BATCH_SIZE):
        index.delete(ids=ids[i : i + _DELETE_BATCH_SIZE], namespace=ns)


def delete_by_prefix(prefix: str, namespace: str | None = None) -> None:
    """Delete every record whose id starts with `prefix`.

    Chunk ids are derived from the document that owns them (`{document_id}#{chunk_index}` — see
    routers/knowledge.py), so Pinecone itself is now the only record of which chunks exist; there
    is no Postgres ledger to look them up in. Deleting by metadata filter isn't supported on
    serverless indexes, so this uses id-prefix listing, which is Pinecone's documented pattern for
    exactly this case (hence the `#` separator convention).

    Ids are collected fully before any delete is issued — deleting while still paginating the
    listing would shift the pages underneath us and silently skip chunks.
    """
    index = _get_index()
    ns = namespace or settings.pinecone_namespace
    ids = [vector.id for page in index.list(prefix=prefix, namespace=ns) for vector in page.vectors]
    if not ids:
        return
    logger.info("pinecone.index: deleting %d record(s) with prefix %s", len(ids), prefix)
    delete(ids, namespace=ns)


def search(query: str, top_k: int, namespace: str | None = None) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query."""
    if not query.strip():
        return []

    index = _get_index()
    query_vector = embed_query(query)
    response = index.query(
        namespace=namespace or settings.pinecone_namespace,
        top_k=top_k,
        vector=query_vector,
        include_metadata=True,
    )
    return [
        {
            "id": match.id,
            "text": match.metadata.get("text", ""),
            "source": match.metadata.get("source", ""),
            "score": match.score,
        }
        for match in response.matches
    ]
