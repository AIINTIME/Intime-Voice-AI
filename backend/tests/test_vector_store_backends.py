"""The two Pinecone backends behind app/services/vector_store.py: the classic integrated index (records API) and the Documents
index (Documents API). Mocked Pinecone clients only: no network, no real index.

What it proves: both kinds give the same search shape, the batches respect each API's limit, a prefix delete follows every page,
the namespace wipe guard is the same on both, the Database Setup test tells the two kinds apart, and an unknown or failing
index falls back to the classic API (the platform index never leaves it)."""

import os
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from pinecone.models.pagination import Page, Paginator  # noqa: E402

from app.config import settings  # noqa: E402
from app.services import tenant_storage, vector_store  # noqa: E402
from app.services.tenant_storage import CustomStorage  # noqa: E402

TEXT = "chunk_text"
COLLECTION = str(uuid.uuid4())


# Real SDK field classes are matched by NAME (so the code does not depend on one SDK version's imports); stand-ins with the
# same names are enough here.
class SemanticTextField:  # a classic integrated index
    pass


class StringField:  # a Documents index field
    def __init__(self, embed=True, store_text=None):
        self.embed = object() if embed else None
        self.store_text = store_text


class FloatField:
    pass


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    vector_store._backend_kinds.clear()
    vector_store._tenant_indexes.clear()
    monkeypatch.setattr(vector_store, "_index", None)
    monkeypatch.setattr(vector_store, "_client", None)
    monkeypatch.setattr(settings, "pinecone_text_field", TEXT)
    monkeypatch.setattr(settings, "pinecone_api_key", "platform-key")
    monkeypatch.setattr(settings, "pinecone_index_host", "platform.svc.pinecone.io")
    monkeypatch.setattr(settings, "pinecone_namespace", "__default__")
    yield
    vector_store._backend_kinds.clear()
    vector_store._tenant_indexes.clear()


def _custom(namespace=None):
    return CustomStorage(
        aws_region="ap-south-1", s3_bucket="b", aws_access_key_id="a", aws_secret_access_key="s",
        pinecone_api_key="company-key", pinecone_host="company.svc.pinecone.io", pinecone_index_name="company-index",
        pinecone_namespace=namespace,
    )


def _legacy_index():
    index = MagicMock(name="legacy_index")
    hit = SimpleNamespace(id="doc#0", score=0.9, fields={TEXT: "fees are 500", "source": "fees.pdf"})
    index.search.return_value = SimpleNamespace(result=SimpleNamespace(hits=[hit]))
    return index


class _Doc:
    """What documents.search returns per match: .id, .score and .get(field)."""

    def __init__(self, id, score, **fields):
        self.id, self.score, self._f = id, score, fields

    def get(self, name, default=None):
        return self._f.get(name, default)


def _documents_index():
    index = MagicMock(name="documents_index")
    index.documents.search.return_value = SimpleNamespace(
        matches=[_Doc("doc#0", 0.9, **{TEXT: "fees are 500", "source": "fees.pdf"})]
    )
    return index


def _use_custom(monkeypatch, index, *, fields, namespace=None, describe_error=None):
    """A company on its own index. `fields` is what describe_index reports for the index's schema."""
    custom = _custom(namespace)
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda tenant_id: custom if tenant_id else None)
    client = MagicMock()
    client.Index.return_value = index
    if describe_error:
        client.describe_index.side_effect = describe_error
    else:
        client.describe_index.return_value = SimpleNamespace(schema=SimpleNamespace(fields=fields))
    monkeypatch.setattr(vector_store, "Pinecone", lambda api_key: client)
    return client


TENANT = uuid.uuid4()
DOCUMENTS_FIELDS = {TEXT: StringField(embed=True)}
LEGACY_FIELDS = {TEXT: SemanticTextField()}


def _records(n):
    return [{"_id": f"doc#{i}", "text": f"text {i}", "source": "a.pdf", "chunk_index": i, "page": None} for i in range(n)]


# ---------- classifying a schema ----------


def test_the_text_field_decides_which_kind_of_index_it_is():
    assert vector_store.classify_schema_fields(LEGACY_FIELDS, TEXT)[0] == "legacy"
    assert vector_store.classify_schema_fields(DOCUMENTS_FIELDS, TEXT)[0] == "documents"


@pytest.mark.parametrize(
    "fields,words",
    [
        ({"body": StringField()}, "no text field named 'chunk_text'"),
        ({TEXT: StringField(embed=False)}, "no built-in embedding"),
        ({TEXT: StringField(embed=True, store_text=False)}, "does not keep its text"),
        ({TEXT: FloatField()}, "FloatField"),
        ({}, "could not read"),
        (None, "could not read"),
    ],
)
def test_anything_else_is_refused_with_a_plain_reason(fields, words):
    kind, message = vector_store.classify_schema_fields(fields, TEXT)
    assert kind is None and words in message


# ---------- which backend is chosen ----------


def test_the_platform_index_always_uses_the_classic_api_and_never_looks_the_index_up(monkeypatch):
    index = _legacy_index()
    client = MagicMock()
    client.Index.return_value = index
    monkeypatch.setattr(vector_store, "Pinecone", lambda api_key: client)
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda tenant_id: None)
    vector_store.upsert(_records(1), namespace=COLLECTION, tenant_id=TENANT)
    index.upsert_records.assert_called_once()
    client.describe_index.assert_not_called()


def test_a_company_documents_index_uses_the_documents_api(monkeypatch):
    index = _documents_index()
    _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    vector_store.upsert(_records(2), namespace=COLLECTION, tenant_id=TENANT)
    index.documents.upsert.assert_called_once()
    index.upsert_records.assert_not_called()


def test_a_company_classic_index_uses_the_records_api(monkeypatch):
    index = _legacy_index()
    _use_custom(monkeypatch, index, fields=LEGACY_FIELDS)
    vector_store.upsert(_records(2), namespace=COLLECTION, tenant_id=TENANT)
    index.upsert_records.assert_called_once()


def test_an_unrecognised_or_unreadable_index_falls_back_to_classic_and_is_tried_again_next_time(monkeypatch):
    index = _legacy_index()
    client = _use_custom(monkeypatch, index, fields={TEXT: FloatField()})
    vector_store.upsert(_records(1), namespace=COLLECTION, tenant_id=TENANT)
    index.upsert_records.assert_called_once()
    assert vector_store._backend_kinds == {}  # not remembered
    client.describe_index.side_effect = RuntimeError("pinecone is down")
    vector_store.upsert(_records(1), namespace=COLLECTION, tenant_id=TENANT)
    assert index.upsert_records.call_count == 2
    assert client.describe_index.call_count == 2  # looked at again, not cached as "classic"


def test_the_kind_is_looked_up_once_and_remembered(monkeypatch):
    index = _documents_index()
    client = _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    for _ in range(3):
        vector_store.search("fees", top_k=3, namespace=COLLECTION, tenant_id=TENANT)
    assert client.describe_index.call_count == 1


def test_the_connection_test_primes_the_kind(monkeypatch):
    client = MagicMock()
    client.describe_index.return_value = SimpleNamespace(schema=SimpleNamespace(fields=DOCUMENTS_FIELDS))
    import pinecone

    monkeypatch.setattr(pinecone, "Pinecone", lambda api_key: client)
    result = tenant_storage.check_pinecone(_custom())
    assert result.ok and result.backend == "documents"
    assert vector_store._backend_kinds[("company-key", "company.svc.pinecone.io")] == "documents"


# ---------- upsert ----------


def test_classic_upsert_batches_of_96_and_renames_text():
    index = _legacy_index()
    vector_store._index = index
    vector_store.upsert(_records(200), namespace=COLLECTION)
    sizes = [len(c.kwargs["records"]) for c in index.upsert_records.call_args_list]
    assert sizes == [96, 96, 8]
    first = index.upsert_records.call_args_list[0].kwargs["records"][0]
    assert first[TEXT] == "text 0" and "text" not in first and first["_id"] == "doc#0"


def test_documents_upsert_batches_of_50_keeps_ids_and_fields_and_drops_nulls(monkeypatch):
    index = _documents_index()
    _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    vector_store.upsert(_records(120), namespace=COLLECTION, tenant_id=TENANT)
    calls = index.documents.upsert.call_args_list
    assert [len(c.kwargs["documents"]) for c in calls] == [50, 50, 20]
    first = calls[0].kwargs["documents"][0]
    assert first == {"_id": "doc#0", TEXT: "text 0", "source": "a.pdf", "chunk_index": 0}  # page=None left out
    assert calls[0].kwargs["namespace"] == COLLECTION


def test_an_empty_upsert_never_connects(monkeypatch):
    monkeypatch.setattr(vector_store, "_get_index", MagicMock(side_effect=AssertionError("must not connect")))
    vector_store.upsert([], namespace=COLLECTION)
    vector_store.delete([], namespace=COLLECTION)
    assert vector_store.search("   ", top_k=3, namespace=COLLECTION) == []


# ---------- search: one shape from both ----------


def test_search_returns_the_same_shape_from_both_kinds(monkeypatch):
    vector_store._index = _legacy_index()
    classic = vector_store.search("fees", top_k=3, namespace=COLLECTION)

    documents_index = _documents_index()
    _use_custom(monkeypatch, documents_index, fields=DOCUMENTS_FIELDS)
    documents = vector_store.search("fees", top_k=3, namespace=COLLECTION, tenant_id=TENANT)

    expected = [{"id": "doc#0", "text": "fees are 500", "source": "fees.pdf", "score": 0.9}]
    assert classic == expected and documents == expected


def test_documents_search_asks_for_the_embed_clause_alone_and_the_text_fields(monkeypatch):
    index = _documents_index()
    _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    vector_store.search("what are the fees", top_k=4, namespace=COLLECTION, tenant_id=TENANT)
    kwargs = index.documents.search.call_args.kwargs
    assert kwargs["score_by"] == [{"type": "embed", "field": TEXT, "query": "what are the fees"}]
    assert kwargs["top_k"] == 4 and kwargs["namespace"] == COLLECTION
    assert kwargs["include_fields"] == [TEXT, "source"]  # without this the SDK returns only ids and scores


def test_documents_search_copes_with_a_missing_score_and_missing_fields(monkeypatch):
    index = MagicMock()
    index.documents.search.return_value = SimpleNamespace(matches=[_Doc("d#1", None)])
    _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    assert vector_store.search("x", top_k=1, namespace=COLLECTION, tenant_id=TENANT) == [
        {"id": "d#1", "text": "", "source": "", "score": 0.0}
    ]


def test_classic_search_still_sends_the_text_as_inputs():
    index = _legacy_index()
    vector_store._index = index
    vector_store.search("fees", top_k=2, namespace=COLLECTION)
    kwargs = index.search.call_args.kwargs
    assert kwargs["inputs"] == {"text": "fees"} and kwargs["fields"] == [TEXT, "source"] and kwargs["top_k"] == 2


# ---------- delete by prefix: every page, then delete ----------


def test_classic_prefix_delete_collects_every_page_before_deleting():
    index = MagicMock()
    pages = [SimpleNamespace(vectors=[SimpleNamespace(id=f"doc#{i}") for i in range(0, 3)]), SimpleNamespace(vectors=[SimpleNamespace(id="doc#3")])]
    index.list.return_value = iter(pages)
    vector_store._index = index
    vector_store.delete_by_prefix("doc#", namespace=COLLECTION)
    index.list.assert_called_once_with(prefix="doc#", namespace=COLLECTION)
    index.delete.assert_called_once_with(ids=["doc#0", "doc#1", "doc#2", "doc#3"], namespace=COLLECTION)


def test_documents_prefix_delete_follows_the_real_paginator_across_pages(monkeypatch):
    seen_tokens = []

    def fetch_page(token):
        seen_tokens.append(token)
        if token is None:
            return Page(items=[SimpleNamespace(id="doc#0"), SimpleNamespace(id="doc#1")], pagination_token="next")
        return Page(items=[SimpleNamespace(id="doc#2")], pagination_token=None)

    index = MagicMock()
    index.documents.list.return_value = Paginator(fetch_page=fetch_page, initial_token=None)
    _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    vector_store.delete_by_prefix("doc#", namespace=COLLECTION, tenant_id=TENANT)
    assert seen_tokens == [None, "next"]  # both pages read before the delete
    index.documents.list.assert_called_once_with(namespace=COLLECTION, prefix="doc#")
    index.documents.delete.assert_called_once_with(namespace=COLLECTION, ids=["doc#0", "doc#1", "doc#2"])


def test_ids_are_deleted_in_batches_of_1000_on_both_kinds(monkeypatch):
    ids = [f"doc#{i}" for i in range(2300)]
    classic = _legacy_index()
    vector_store._index = classic
    vector_store.delete(ids, namespace=COLLECTION)
    assert [len(c.kwargs["ids"]) for c in classic.delete.call_args_list] == [1000, 1000, 300]

    documents = _documents_index()
    _use_custom(monkeypatch, documents, fields=DOCUMENTS_FIELDS)
    vector_store.delete(ids, namespace=COLLECTION, tenant_id=TENANT)
    assert [len(c.kwargs["ids"]) for c in documents.documents.delete.call_args_list] == [1000, 1000, 300]


def test_a_prefix_with_nothing_behind_it_deletes_nothing(monkeypatch):
    classic = MagicMock()
    classic.list.return_value = iter([SimpleNamespace(vectors=[])])
    vector_store._index = classic
    vector_store.delete_by_prefix("none#", namespace=COLLECTION)
    classic.delete.assert_not_called()
    documents = MagicMock()
    documents.documents.list.return_value = []
    _use_custom(monkeypatch, documents, fields=DOCUMENTS_FIELDS)
    vector_store.delete_by_prefix("none#", namespace=COLLECTION, tenant_id=TENANT)
    documents.documents.delete.assert_not_called()


# ---------- wiping a namespace ----------


def test_wiping_a_namespace_uses_each_kinds_own_call():
    classic = _legacy_index()
    vector_store._index = classic
    vector_store.delete_namespace(COLLECTION)
    classic.delete.assert_called_once_with(delete_all=True, namespace=COLLECTION)


def test_wiping_a_documents_namespace(monkeypatch):
    index = _documents_index()
    _use_custom(monkeypatch, index, fields=DOCUMENTS_FIELDS)
    vector_store.delete_namespace(COLLECTION, tenant_id=TENANT)
    index.documents.delete.assert_called_once_with(namespace=COLLECTION, delete_all=True)


@pytest.mark.parametrize("bad", ["", "   ", "__default__", "default", "not-a-uuid", None])
def test_the_wipe_guard_refuses_anything_but_a_collection_id_on_both_kinds(monkeypatch, bad):
    classic = _legacy_index()
    vector_store._index = classic
    with pytest.raises(ValueError):
        vector_store.delete_namespace(bad)
    classic.delete.assert_not_called()

    documents = _documents_index()
    _use_custom(monkeypatch, documents, fields=DOCUMENTS_FIELDS)
    with pytest.raises(ValueError):
        vector_store.delete_namespace(bad, tenant_id=TENANT)
    documents.documents.delete.assert_not_called()


class _NotFound(Exception):
    def __init__(self, status_code=None, status=None, message="Namespace not found"):
        super().__init__(message)
        if status_code is not None:
            self.status_code = status_code
        if status is not None:
            self.status = status


@pytest.mark.parametrize("error", [_NotFound(status_code=404), _NotFound(status=404), _NotFound(message="Namespace not found")])
def test_a_namespace_that_never_existed_is_not_an_error_on_either_sdk_shape(monkeypatch, error):
    classic = _legacy_index()
    classic.delete.side_effect = error
    vector_store._index = classic
    vector_store.delete_namespace(COLLECTION)  # SDK 10 reports .status_code, SDK 9 reported .status

    documents = _documents_index()
    documents.documents.delete.side_effect = error
    _use_custom(monkeypatch, documents, fields=DOCUMENTS_FIELDS)
    vector_store.delete_namespace(COLLECTION, tenant_id=TENANT)


def test_any_other_error_while_wiping_is_raised(monkeypatch):
    classic = _legacy_index()
    classic.delete.side_effect = _NotFound(status_code=500, message="boom")
    vector_store._index = classic
    with pytest.raises(Exception):
        vector_store.delete_namespace(COLLECTION)


# ---------- the company's own namespace prefix applies to both ----------


def test_a_company_namespace_prefix_is_applied_on_both_kinds(monkeypatch):
    documents = _documents_index()
    _use_custom(monkeypatch, documents, fields=DOCUMENTS_FIELDS, namespace="acme")
    vector_store.search("fees", top_k=1, namespace=COLLECTION, tenant_id=TENANT)
    assert documents.documents.search.call_args.kwargs["namespace"] == f"acme-{COLLECTION}"
    classic = _legacy_index()
    vector_store._backend_kinds.clear()
    vector_store._tenant_indexes.clear()
    _use_custom(monkeypatch, classic, fields=LEGACY_FIELDS, namespace="acme")
    vector_store.search("fees", top_k=1, namespace=COLLECTION, tenant_id=TENANT)
    assert classic.search.call_args.kwargs["namespace"] == f"acme-{COLLECTION}"


# ---------- the Database Setup connection test ----------


def _check(monkeypatch, *, fields=None, embed=None, stats_error=None, schema=True):
    import pinecone

    client = MagicMock()
    description = SimpleNamespace(schema=SimpleNamespace(fields=fields)) if schema else MagicMock(embed=embed)
    client.describe_index.return_value = description
    if stats_error:
        client.Index.return_value.describe_index_stats.side_effect = stats_error
    monkeypatch.setattr(pinecone, "Pinecone", lambda api_key: client)
    return tenant_storage.check_pinecone(_custom())


def test_the_test_button_recognises_a_classic_index(monkeypatch):
    result = _check(monkeypatch, fields=LEGACY_FIELDS)
    assert result.ok and result.backend == "legacy" and "built-in embedding" in result.message


def test_the_test_button_recognises_a_documents_index(monkeypatch):
    result = _check(monkeypatch, fields=DOCUMENTS_FIELDS)
    assert result.ok and result.backend == "documents" and "Documents index" in result.message


@pytest.mark.parametrize(
    "fields,words",
    [
        ({"body": StringField()}, "no text field named 'chunk_text'"),
        ({TEXT: StringField(embed=False)}, "no built-in embedding"),
        ({TEXT: StringField(embed=True, store_text=False)}, "does not keep its text"),
    ],
)
def test_the_test_button_explains_an_index_it_cannot_use(monkeypatch, fields, words):
    result = _check(monkeypatch, fields=fields)
    assert result.ok is False and result.backend is None and words in result.message


def test_the_test_button_still_reads_the_old_embed_shape_when_there_is_no_schema(monkeypatch):
    assert _check(monkeypatch, schema=False, embed=MagicMock(field_map={"text": TEXT})).backend == "legacy"
    assert "no built-in embedding" in _check(monkeypatch, schema=False, embed=None).message


def test_the_test_button_still_explains_a_rejected_key(monkeypatch):
    error = Exception("unauthorized")
    error.status_code = 401
    result = _check(monkeypatch, fields=DOCUMENTS_FIELDS, stats_error=error)
    assert result.ok is False and "rejected this API key" in result.message


# ---------- the SDK is pinned ----------


def test_the_pinecone_sdk_is_pinned_to_an_exact_version():
    from pathlib import Path

    lines = (Path(__file__).resolve().parents[1] / "requirements.txt").read_text(encoding="utf-8").splitlines()
    pins = [line for line in lines if line.strip().lower().startswith("pinecone")]
    assert pins == ["pinecone==10.3.0"]
