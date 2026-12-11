"""Knowledge Base storage and search on a Pinecone index with INTEGRATED embedding.

The index (`hiandhello`) has an embedding model attached (llama-text-embed-v2, 1024 dimensions,
cosine; its text field is `settings.pinecone_text_field`, "chunk_text"). So this module sends and
searches plain TEXT through Pinecone's records API and Pinecone creates the vectors itself. No
other embedding provider (OpenAI included) is called for the Knowledge Base, which keeps the
embedding cost on one bill and removes a second thing that can run out of credit.

History: 2026-08-26 used integrated embedding; 2026-09-05 (7d8bc62) moved to OpenAI vectors because
the index then had no model; the index has since been recreated with llama, so this is back on
integrated embedding. Vectors stored by the OpenAI version are NOT compatible with llama search:
re-upload any document that was indexed before this change.

API verified against the installed `pinecone` package (v9.1.0) source, not assumed from docs:
`Index.upsert_records(namespace=, records=[{"_id", <text field>, ...}])` and
`Index.search(namespace=, top_k=, inputs={"text": q}, fields=[...])` returning a response whose
`result.hits` each have `.id`, `.score` and `.fields` (dict).
"""

import logging
import threading
import uuid

from pinecone import Pinecone

from app.config import settings
from app.providers.errors import ProviderNotConfigured
from app.services import tenant_storage

logger = logging.getLogger("vector_store")

_client: Pinecone | None = None
_index = None

# One connection per tenant-owned index, keyed by (api key, host) so a changed key or host builds a fresh one.
_tenant_indexes: dict[tuple[str, str], object] = {}
_tenant_indexes_lock = threading.Lock()


def _get_index(tenant_id: uuid.UUID | None = None):
    """The platform index, or the tenant's own index when that tenant chose its own storage (Settings > Database
    Setup). A tenant that chose its own storage never falls back to the platform index: if its settings cannot be
    read, tenant_storage raises TenantStorageError."""
    global _client, _index
    custom = tenant_storage.get_custom_storage(tenant_id)
    if custom is not None:
        key = (custom.pinecone_api_key, custom.pinecone_host)
        with _tenant_indexes_lock:
            if key not in _tenant_indexes:
                _tenant_indexes[key] = Pinecone(api_key=custom.pinecone_api_key).Index(host=custom.pinecone_host)
            return _tenant_indexes[key]
    if not settings.pinecone_api_key or not settings.pinecone_index_host:
        raise ProviderNotConfigured("pinecone")
    if _index is None:
        _client = Pinecone(api_key=settings.pinecone_api_key)
        _index = _client.Index(host=settings.pinecone_index_host)
    return _index


def _namespace(namespace: str | None, tenant_id: uuid.UUID | None) -> str:
    """The namespace to use. A tenant's own optional namespace is put in front of the collection's, so the tenant can
    keep Hi & Hello data apart from anything else in their index."""
    base = namespace or settings.pinecone_namespace
    custom = tenant_storage.get_custom_storage(tenant_id)
    if custom is not None and custom.pinecone_namespace:
        return f"{custom.pinecone_namespace}-{base}"
    return base


# Pinecone accepts at most 96 text records per upsert_records request when it embeds them itself.
_UPSERT_BATCH_SIZE = 96


def upsert(records: list[dict], namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> None:
    """Each record must have an `_id` plus a `text` field (and any extra metadata fields, e.g.
    `source`, `chunk_index`, `page`). `text` is renamed to the index's text field and Pinecone
    embeds it server-side. Batches into groups of `_UPSERT_BATCH_SIZE` automatically."""
    if not records:
        return
    index = _get_index(tenant_id)
    ns = _namespace(namespace, tenant_id)
    text_field = settings.pinecone_text_field
    payload = []
    for r in records:
        record = {k: v for k, v in r.items() if k != "text"}
        record[text_field] = r["text"]
        payload.append(record)
    for i in range(0, len(payload), _UPSERT_BATCH_SIZE):
        index.upsert_records(namespace=ns, records=payload[i : i + _UPSERT_BATCH_SIZE])


# Pinecone caps a delete-by-id request at 1000 ids.
_DELETE_BATCH_SIZE = 1000


def delete(ids: list[str], namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> None:
    if not ids:
        return
    index = _get_index(tenant_id)
    ns = _namespace(namespace, tenant_id)
    for i in range(0, len(ids), _DELETE_BATCH_SIZE):
        index.delete(ids=ids[i : i + _DELETE_BATCH_SIZE], namespace=ns)


def delete_by_prefix(prefix: str, namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> None:
    """Delete every record whose id starts with `prefix`.

    Chunk ids are derived from the document that owns them (`{document_id}#{chunk_index}` — see
    routers/knowledge.py), so Pinecone itself is now the only record of which chunks exist; there
    is no Postgres ledger to look them up in. Deleting by metadata filter isn't supported on
    serverless indexes, so this uses id-prefix listing, which is Pinecone's documented pattern for
    exactly this case (hence the `#` separator convention).

    Ids are collected fully before any delete is issued — deleting while still paginating the
    listing would shift the pages underneath us and silently skip chunks.
    """
    index = _get_index(tenant_id)
    ns = _namespace(namespace, tenant_id)
    ids = [vector.id for page in index.list(prefix=prefix, namespace=ns) for vector in page.vectors]
    if not ids:
        return
    logger.info("pinecone.index: deleting %d record(s) with prefix %s", len(ids), prefix)
    # `ns` is already the final namespace here, so hand it on as the base without the tenant prefix being applied twice.
    for i in range(0, len(ids), _DELETE_BATCH_SIZE):
        index.delete(ids=ids[i : i + _DELETE_BATCH_SIZE], namespace=ns)


def delete_namespace(namespace: str, tenant_id: uuid.UUID | None = None) -> None:
    """Delete every record in ONE collection's namespace (the namespace is the collection id). Used when a company moves from the
    platform storage to its own: no search data of its may stay behind, not even a chunk whose document row is gone.

    Safety: only a collection-id namespace is accepted. A blank or default namespace would wipe other data in the shared platform
    index (it also holds other environments' namespaces), so anything that is not a UUID raises ValueError and nothing is sent."""
    try:
        uuid.UUID(str(namespace))
    except (ValueError, AttributeError, TypeError) as exc:
        raise ValueError("delete_namespace needs a collection id") from exc
    index = _get_index(tenant_id)
    ns = _namespace(str(namespace), tenant_id)
    try:
        index.delete(delete_all=True, namespace=ns)
    except Exception as exc:
        if getattr(exc, "status", None) == 404 or "not found" in str(exc).lower():
            return  # the namespace never held anything (nothing was ever uploaded to this collection)
        raise
    logger.info("pinecone.index: deleted namespace %s", ns)


def search(query: str, top_k: int, namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query."""
    if not query.strip():
        return []

    index = _get_index(tenant_id)
    text_field = settings.pinecone_text_field
    response = index.search(
        namespace=_namespace(namespace, tenant_id),
        top_k=top_k,
        inputs={"text": query},
        fields=[text_field, "source"],
    )
    return [
        {
            "id": hit.id,
            "text": hit.fields.get(text_field, ""),
            "source": hit.fields.get("source", ""),
            "score": hit.score,
        }
        for hit in response.result.hits
    ]
