"""Knowledge Base storage and search on a Pinecone index with INTEGRATED embedding.

Pinecone creates the vectors itself: this module sends and searches plain TEXT, so no other embedding provider is called
for the Knowledge Base. The text field is `settings.pinecone_text_field` ("chunk_text").

Two kinds of index can hold that text, and each has its own API. Both are behind the same public functions below
(`upsert`, `delete`, `delete_by_prefix`, `delete_namespace`, `search`), so no caller changes:

  * "legacy": an older index with integrated embedding (the platform's own index `hiandhello-kb`, and a company index made
    with create-for-model). Written through the records API: `Index.upsert_records`, `Index.search(inputs={"text": ...})`,
    `Index.list`, `Index.delete`.
  * "documents": an index made in the newer Pinecone console, whose text field is a `string` field declared with
    `embed`. A legacy call on it fails with HTTP 400 ("document schema", PRD section 9.23). Written through
    `Index.documents`: `upsert`, `search(score_by=[{"type": "embed", ...}])`, `list`, `delete`.

Which one is used: the platform index is always legacy. A company's own index is looked at once (its schema is read from
Pinecone), the answer is kept in memory per (API key, host), and an index that cannot be classified falls back to legacy.

API facts were read from the installed `pinecone` 10.3.0 source, not assumed (PRD section 9.23 has the reason for this
backend): `documents.search`
takes `score_by=[{"type": "embed", "field": <text field>, "query": <text>}]` alone in the list, returns `.matches` whose
items have `.id`, `.score` and `.get(field)`; `documents.list` returns a paginator of items with `.id`; `documents.delete`
takes exactly one of `ids` (at most 1000), `filter` or `delete_all`; a document id is 1 to 512 ASCII characters.

History: 2026-08-26 used integrated embedding; 2026-09-05 (7d8bc62) moved to OpenAI vectors because the index then had no
model; the index has since been recreated with llama, so this is back on integrated embedding. Vectors stored by the OpenAI
version are NOT compatible with llama search: re-upload any document that was indexed before that change.
"""

import logging
import threading
import uuid

from pinecone import Pinecone

from app.config import settings
from app.providers.errors import ProviderNotConfigured
from app.services import tenant_storage

logger = logging.getLogger("vector_store")

BACKEND_LEGACY = "legacy"
BACKEND_DOCUMENTS = "documents"

_client: Pinecone | None = None
_index = None

# One connection per tenant-owned index, keyed by (api key, host) so a changed key or host builds a fresh one.
_tenant_indexes: dict[tuple[str, str], object] = {}
_tenant_indexes_lock = threading.Lock()

# Which kind of index a company's own index is, keyed the same way. Only a successful classification is kept, so a
# Pinecone hiccup on the first use is tried again next time instead of being remembered as "legacy".
_backend_kinds: dict[tuple[str, str], str] = {}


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


# ---------- which kind of index is this? ----------


def classify_schema_fields(fields, text_field: str) -> tuple[str | None, str]:
    """What kind of index the schema describes, judged by how its text field is declared. Returns (kind, message):
    kind is BACKEND_LEGACY or BACKEND_DOCUMENTS, or None with a plain-words reason the index cannot be used.

    Reads class names, not classes, so it does not depend on one SDK version's imports. A legacy integrated index shows
    its text field as `SemanticTextField`; a documents index shows a `StringField` that has an `embed` setting."""
    if not isinstance(fields, dict) or not fields:
        return None, "Hi & Hello could not read this index's fields."
    field = fields.get(text_field)
    if field is None:
        return None, (
            f"The index has no text field named '{text_field}'. Create the index with a text field called '{text_field}' "
            "that has built-in embedding."
        )
    kind = type(field).__name__
    if kind == "SemanticTextField":
        return BACKEND_LEGACY, "classic index with built-in embedding"
    if kind == "StringField":
        if getattr(field, "embed", None) is None:
            return None, f"The field '{text_field}' has no built-in embedding. Declare it as a text field with embedding (embed)."
        if getattr(field, "store_text", None) is False:
            return None, f"The field '{text_field}' does not keep its text, so search cannot show it. Keep the text stored."
        return BACKEND_DOCUMENTS, "Documents index with built-in embedding"
    return None, f"The field '{text_field}' is a {kind}, but it must be a text field with built-in embedding."


def remember_backend_kind(api_key: str, host: str, kind: str) -> None:
    """Called by the Database Setup connection test, so the first real upload does not have to look the index up again."""
    with _tenant_indexes_lock:
        _backend_kinds[(api_key, host)] = kind


def _backend_kind(custom) -> str:
    """The kind of a company's own index. Unknown or failing: legacy (nothing is remembered, so it is tried again)."""
    key = (custom.pinecone_api_key, custom.pinecone_host)
    with _tenant_indexes_lock:
        known = _backend_kinds.get(key)
    if known:
        return known
    try:
        description = Pinecone(api_key=custom.pinecone_api_key).describe_index(custom.pinecone_index_name)
        fields = getattr(getattr(description, "schema", None), "fields", None)
        kind, message = classify_schema_fields(fields, settings.pinecone_text_field)
    except Exception as exc:  # noqa: BLE001
        status = getattr(exc, "status_code", None) or getattr(exc, "status", None)
        logger.warning("VECTOR_STORE_BACKEND_DETECTION_FAILED status=%s type=%s, using the classic API", status or "-", type(exc).__name__)
        return BACKEND_LEGACY
    if kind is None:
        logger.warning("VECTOR_STORE_BACKEND_UNRECOGNISED reason=%s, using the classic API", message)
        return BACKEND_LEGACY
    remember_backend_kind(custom.pinecone_api_key, custom.pinecone_host, kind)
    return kind


def _is_not_found(exc: Exception) -> bool:
    """A missing namespace. Pinecone SDK 9 put the HTTP code in `.status`, SDK 10 in `.status_code`."""
    status = getattr(exc, "status_code", None) or getattr(exc, "status", None)
    return status == 404 or "not found" in str(exc).lower()


# ---------- the two backends (same five operations, already-resolved namespace) ----------

# Pinecone accepts at most 96 text records per upsert_records request when it embeds them itself.
_UPSERT_BATCH_SIZE = 96
# Documents API: the SDK allows 1000 per request, the server takes fewer on an index that embeds text and does not say how
# many. 50 is the SDK's own documented batch size for exactly that case. [TO CONFIRM the exact server limit]
_DOCUMENTS_UPSERT_BATCH_SIZE = 50
# Pinecone caps a delete-by-id request at 1000 ids (both APIs).
_DELETE_BATCH_SIZE = 1000


class _LegacyBackend:
    """The records API of an older integrated-embedding index. This is the code that always was here."""

    kind = BACKEND_LEGACY

    def __init__(self, index):
        self.index = index

    def upsert(self, ns: str, payload: list[dict]) -> None:
        for i in range(0, len(payload), _UPSERT_BATCH_SIZE):
            self.index.upsert_records(namespace=ns, records=payload[i : i + _UPSERT_BATCH_SIZE])

    def delete_ids(self, ns: str, ids: list[str]) -> None:
        for i in range(0, len(ids), _DELETE_BATCH_SIZE):
            self.index.delete(ids=ids[i : i + _DELETE_BATCH_SIZE], namespace=ns)

    def list_ids(self, ns: str, prefix: str) -> list[str]:
        return [vector.id for page in self.index.list(prefix=prefix, namespace=ns) for vector in page.vectors]

    def wipe(self, ns: str) -> None:
        self.index.delete(delete_all=True, namespace=ns)

    def search(self, ns: str, query: str, top_k: int, text_field: str) -> list[dict]:
        response = self.index.search(namespace=ns, top_k=top_k, inputs={"text": query}, fields=[text_field, "source"])
        return [
            {
                "id": hit.id,
                "text": hit.fields.get(text_field, ""),
                "source": hit.fields.get("source", ""),
                "score": hit.score,
            }
            for hit in response.result.hits
        ]


class _DocumentsBackend:
    """The Documents API of an index whose text field is a `string` field with `embed`."""

    kind = BACKEND_DOCUMENTS

    def __init__(self, index):
        self.documents = index.documents

    def upsert(self, ns: str, payload: list[dict]) -> None:
        # A document may not hold a null value; leave the key out instead.
        clean = [{k: v for k, v in record.items() if v is not None} for record in payload]
        for i in range(0, len(clean), _DOCUMENTS_UPSERT_BATCH_SIZE):
            self.documents.upsert(namespace=ns, documents=clean[i : i + _DOCUMENTS_UPSERT_BATCH_SIZE])

    def delete_ids(self, ns: str, ids: list[str]) -> None:
        for i in range(0, len(ids), _DELETE_BATCH_SIZE):
            self.documents.delete(namespace=ns, ids=ids[i : i + _DELETE_BATCH_SIZE])

    def list_ids(self, ns: str, prefix: str) -> list[str]:
        # The paginator follows every page by itself.
        return [document.id for document in self.documents.list(namespace=ns, prefix=prefix)]

    def wipe(self, ns: str) -> None:
        self.documents.delete(namespace=ns, delete_all=True)

    def search(self, ns: str, query: str, top_k: int, text_field: str) -> list[dict]:
        response = self.documents.search(
            namespace=ns,
            score_by=[{"type": "embed", "field": text_field, "query": query}],
            top_k=top_k,
            include_fields=[text_field, "source"],
        )
        return [
            {
                "id": match.id,
                "text": match.get(text_field, "") or "",
                "source": match.get("source", "") or "",
                "score": float(match.score) if match.score is not None else 0.0,
            }
            for match in response.matches
        ]


def _backend(tenant_id: uuid.UUID | None):
    """The backend for this tenant's index. The platform index, and any company index that cannot be classified, use the
    legacy backend."""
    index = _get_index(tenant_id)
    custom = tenant_storage.get_custom_storage(tenant_id)
    if custom is not None and _backend_kind(custom) == BACKEND_DOCUMENTS:
        return _DocumentsBackend(index)
    return _LegacyBackend(index)


# ---------- the public functions (signatures unchanged) ----------


def upsert(records: list[dict], namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> None:
    """Each record must have an `_id` plus a `text` field (and any extra metadata fields, e.g.
    `source`, `chunk_index`, `page`). `text` is renamed to the index's text field and Pinecone
    embeds it server-side. Batches automatically (96 per request on a classic index, 50 on a Documents index)."""
    if not records:
        return
    backend = _backend(tenant_id)
    ns = _namespace(namespace, tenant_id)
    text_field = settings.pinecone_text_field
    payload = []
    for r in records:
        record = {k: v for k, v in r.items() if k != "text"}
        record[text_field] = r["text"]
        payload.append(record)
    backend.upsert(ns, payload)


def delete(ids: list[str], namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> None:
    if not ids:
        return
    backend = _backend(tenant_id)
    backend.delete_ids(_namespace(namespace, tenant_id), ids)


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
    backend = _backend(tenant_id)
    ns = _namespace(namespace, tenant_id)
    ids = backend.list_ids(ns, prefix)
    if not ids:
        return
    logger.info("pinecone.index: deleting %d record(s) with prefix %s (%s index)", len(ids), prefix, backend.kind)
    backend.delete_ids(ns, ids)


def list_ids(namespace: str, tenant_id: uuid.UUID | None = None, prefix: str | None = None) -> list[str]:
    """Every record id in ONE collection's namespace (read only). A namespace that never held anything gives []. Used to find what a
    company's own index already holds (app/services/kb_restore.py). The namespace must be a collection id."""
    try:
        uuid.UUID(str(namespace))
    except (ValueError, AttributeError, TypeError) as exc:
        raise ValueError("list_ids needs a collection id") from exc
    backend = _backend(tenant_id)
    try:
        return backend.list_ids(_namespace(str(namespace), tenant_id), prefix)  # type: ignore[arg-type]
    except Exception as exc:
        if _is_not_found(exc):
            return []
        raise


def delete_namespace(namespace: str, tenant_id: uuid.UUID | None = None) -> None:
    """Delete every record in ONE collection's namespace (the namespace is the collection id). Used when a company moves from the
    platform storage to its own: no search data of its may stay behind, not even a chunk whose document row is gone.

    Safety: only a collection-id namespace is accepted. A blank or default namespace would wipe other data in the shared platform
    index (it also holds other environments' namespaces), so anything that is not a UUID raises ValueError and nothing is sent.
    The guard runs before any connection and is the same for both kinds of index."""
    try:
        uuid.UUID(str(namespace))
    except (ValueError, AttributeError, TypeError) as exc:
        raise ValueError("delete_namespace needs a collection id") from exc
    backend = _backend(tenant_id)
    ns = _namespace(str(namespace), tenant_id)
    try:
        backend.wipe(ns)
    except Exception as exc:
        if _is_not_found(exc):
            return  # the namespace never held anything (nothing was ever uploaded to this collection)
        raise
    logger.info("pinecone.index: deleted namespace %s (%s index)", ns, backend.kind)


def search(query: str, top_k: int, namespace: str | None = None, tenant_id: uuid.UUID | None = None) -> list[dict]:
    """Returns [{id, text, source, score}, ...], best match first. Empty for a blank query. The same shape from both kinds
    of index."""
    if not query.strip():
        return []
    backend = _backend(tenant_id)
    return backend.search(_namespace(namespace, tenant_id), query, top_k, settings.pinecone_text_field)
