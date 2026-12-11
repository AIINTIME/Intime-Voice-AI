"""Knowledge Base on Pinecone's integrated embedding (llama-text-embed-v2): the app sends and searches TEXT
and never calls an embedding provider. Also the delete fix and the readable upload and query errors.
No real Pinecone, database or network.

The Pinecone calls are checked against the REAL SDK signatures (create_autospec / signature.bind), so a
wrong argument fails here instead of in production.
"""

import inspect
import io
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, create_autospec, patch

import pytest
from fastapi import HTTPException, UploadFile
from pinecone.index import Index

from app.config import settings
from app.providers.errors import ProviderNotConfigured
from app.routers import knowledge as kb
from app.services import vector_store

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


@pytest.fixture(autouse=True)
def _storage_chosen(monkeypatch):
    """These tests are about the upload pipeline, so the organisation has already chosen where its files go (the gate itself is tested
    in tests/test_storage_choice.py). They call the route function directly with a mock session."""
    monkeypatch.setattr(kb.storage_choice, "get_choice", lambda db, tenant_id: kb.storage_choice.Choice("managed"))
    monkeypatch.setattr(kb.tenant_folder, "assert_unique", lambda db, tenant_id: None)  # the mock session cannot answer it (tests/test_storage_folder.py)


def _index():
    return create_autospec(Index, instance=True)


# ---- vector_store -------------------------------------------------------------------------------


def test_upsert_sends_text_records_under_the_index_text_field_and_never_embeds_itself(monkeypatch):
    monkeypatch.setattr(settings, "pinecone_text_field", "chunk_text")
    index = _index()
    with patch.object(vector_store, "_get_index", return_value=index):
        vector_store.upsert(
            [{"_id": "d#0", "text": "hello", "source": "a.txt", "chunk_index": 0, "page": 2}], namespace="col-1"
        )
    index.upsert_records.assert_called_once()
    kwargs = index.upsert_records.call_args.kwargs
    assert kwargs["namespace"] == "col-1"
    assert kwargs["records"] == [{"_id": "d#0", "chunk_text": "hello", "source": "a.txt", "chunk_index": 0, "page": 2}]
    index.upsert.assert_not_called()  # raw vectors are no longer sent


def test_upsert_batches_of_96():
    index = _index()
    records = [{"_id": f"d#{i}", "text": f"t{i}"} for i in range(200)]
    with patch.object(vector_store, "_get_index", return_value=index):
        vector_store.upsert(records, namespace="n")
    sizes = [len(c.kwargs["records"]) for c in index.upsert_records.call_args_list]
    assert sizes == [96, 96, 8]


def test_upsert_of_nothing_does_not_even_connect():
    with patch.object(vector_store, "_get_index", side_effect=AssertionError("must not connect")):
        vector_store.upsert([], namespace="n")


def test_search_sends_the_query_text_and_maps_hits_to_the_same_shape_as_before(monkeypatch):
    monkeypatch.setattr(settings, "pinecone_text_field", "chunk_text")
    index = _index()
    hit = SimpleNamespace(id="d#3", score=0.82, fields={"chunk_text": "refund in 7 days", "source": "policy.pdf"})
    index.search.return_value = SimpleNamespace(result=SimpleNamespace(hits=[hit]))
    with patch.object(vector_store, "_get_index", return_value=index):
        results = vector_store.search("how long for a refund", top_k=4, namespace="col-1")
    kwargs = index.search.call_args.kwargs
    assert kwargs["namespace"] == "col-1" and kwargs["top_k"] == 4
    assert kwargs["inputs"] == {"text": "how long for a refund"}
    assert results == [{"id": "d#3", "text": "refund in 7 days", "source": "policy.pdf", "score": 0.82}]


def test_blank_search_makes_no_call():
    with patch.object(vector_store, "_get_index", side_effect=AssertionError("must not connect")):
        assert vector_store.search("   ", top_k=3, namespace="n") == []


def test_the_installed_pinecone_sdk_accepts_exactly_these_calls():
    inspect.signature(Index.upsert_records).bind(None, records=[{"_id": "x", "chunk_text": "t"}], namespace="n")
    inspect.signature(Index.search).bind(None, namespace="n", top_k=3, inputs={"text": "q"}, fields=["chunk_text", "source"])


def test_no_embedding_provider_is_used_for_the_knowledge_base():
    with pytest.raises(ImportError):
        import app.services.embeddings  # noqa: F401  (removed: Pinecone embeds the text itself)


# ---- upload ------------------------------------------------------------------------------------------


def _upload(name: str, data: bytes, content_type: str = ""):
    return UploadFile(file=io.BytesIO(data), filename=name, headers={"content-type": content_type} if content_type else None)


def _db_with_collection():
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)

    def fill(row):  # what the database does on commit and refresh
        row.id = row.id or uuid.uuid4()
        row.updated_at = datetime.now(timezone.utc)

    db.refresh.side_effect = fill
    return db


async def test_unsupported_file_is_refused_415_and_leaves_no_row_behind():
    db = _db_with_collection()
    with pytest.raises(HTTPException) as err:
        await kb.upload_document(uuid.uuid4(), file=_upload("old.doc", b"x"), db=db)
    assert err.value.status_code == 415 and "Supported types" in err.value.detail
    db.add.assert_not_called()


async def test_unreadable_file_is_refused_422_and_leaves_no_row_behind():
    db = _db_with_collection()
    with pytest.raises(HTTPException) as err:
        await kb.upload_document(uuid.uuid4(), file=_upload("c.json", b"{oops"), db=db)
    assert err.value.status_code == 422 and "not valid JSON" in err.value.detail
    db.add.assert_not_called()


async def test_file_over_the_size_limit_is_refused_413(monkeypatch):
    monkeypatch.setattr(settings, "kb_max_upload_mb", 1)
    db = _db_with_collection()
    with pytest.raises(HTTPException) as err:
        await kb.upload_document(uuid.uuid4(), file=_upload("big.txt", b"x" * (1024 * 1024 + 1)), db=db)
    assert err.value.status_code == 413 and "1 MB" in err.value.detail
    db.add.assert_not_called()


async def test_search_service_failure_marks_the_document_failed_and_returns_502():
    db = _db_with_collection()
    with (
        patch.object(kb, "storage") as storage,
        patch.object(kb.vector_store, "upsert", side_effect=RuntimeError("quota exceeded")),
    ):
        storage.save_kb_document.return_value = "voiceai-kb-documents/k.txt"
        with pytest.raises(HTTPException) as err:
            await kb.upload_document(uuid.uuid4(), file=_upload("a.txt", b"hello world"), db=db)
    assert err.value.status_code == 502 and "quota exceeded" in err.value.detail
    document = db.add.call_args.args[0]
    assert document.status == "failed"


async def test_pinecone_not_configured_is_a_clear_503():
    db = _db_with_collection()
    with (
        patch.object(kb, "storage") as storage,
        patch.object(kb.vector_store, "upsert", side_effect=ProviderNotConfigured("pinecone")),
    ):
        storage.save_kb_document.return_value = "k"
        with pytest.raises(HTTPException) as err:
            await kb.upload_document(uuid.uuid4(), file=_upload("a.txt", b"hello"), db=db)
    assert err.value.status_code == 503 and "Pinecone" in err.value.detail


async def test_storage_failure_is_reported_as_a_storage_problem_not_a_search_problem():
    db = _db_with_collection()
    with patch.object(kb, "storage") as storage:
        storage.save_kb_document.side_effect = OSError("bucket missing")
        with pytest.raises(HTTPException) as err:
            await kb.upload_document(uuid.uuid4(), file=_upload("a.txt", b"hello"), db=db)
    assert err.value.status_code == 502 and "saved to storage" in err.value.detail and "bucket missing" in err.value.detail


async def test_a_good_csv_is_indexed_into_its_own_collection_namespace():
    db = _db_with_collection()
    collection_id = uuid.uuid4()
    with patch.object(kb, "storage") as storage, patch.object(kb.vector_store, "upsert") as upsert:
        storage.save_kb_document.return_value = "voiceai-kb-documents/k.csv"
        out = await kb.upload_document(collection_id, file=_upload("d.csv", b"customer,due\nAsha,1200\n"), db=db)
    upsert.assert_called_once()
    records = upsert.call_args.args[0]
    assert "customer: Asha; due: 1200" in records[0]["text"] and records[0]["source"] == "d.csv"
    assert upsert.call_args.kwargs["namespace"] == str(collection_id)
    assert db.add.call_args.args[0].status == "indexed"
    assert out is not None


# ---- delete collection (recycle bin, two-layer soft delete) ------------------------------------------


def test_delete_collection_only_sets_deleted_at_nothing_else_is_touched():
    collection_id = uuid.uuid4()
    collection = MagicMock(id=collection_id, deleted_at=None, purged_at=None)
    db = MagicMock()
    db.get.return_value = collection

    assert kb.delete_collection(collection_id, db=db) is None

    assert collection.deleted_at is not None
    db.delete.assert_not_called()  # the row itself is never removed
    db.commit.assert_called_once()


def test_delete_collection_404s_on_a_collection_already_in_the_recycle_bin():
    db = MagicMock()
    db.get.return_value = MagicMock(deleted_at=datetime.now(timezone.utc), purged_at=None)
    with pytest.raises(HTTPException) as err:
        kb.delete_collection(uuid.uuid4(), db=db)
    assert err.value.status_code == 404


def test_restore_collection_clears_deleted_at():
    now = datetime.now(timezone.utc)
    collection = MagicMock(id=uuid.uuid4(), client="Acme", created_at=now, updated_at=now, deleted_at=now, purged_at=None)
    collection.name = "Policies"  # MagicMock(name=...) sets the mock's own repr name, not an attribute
    db = MagicMock()
    db.get.return_value = collection
    out = kb.restore_collection(uuid.uuid4(), db=db)
    assert collection.deleted_at is None
    assert out.deleted_at is None
    db.commit.assert_called_once()


def test_restore_collection_404s_when_not_in_the_recycle_bin():
    db = MagicMock()
    db.get.return_value = MagicMock(deleted_at=None, purged_at=None)
    with pytest.raises(HTTPException) as err:
        kb.restore_collection(uuid.uuid4(), db=db)
    assert err.value.status_code == 404


def test_restore_collection_404s_once_purged():
    db = MagicMock()
    db.get.return_value = MagicMock(deleted_at=datetime.now(timezone.utc), purged_at=datetime.now(timezone.utc))
    with pytest.raises(HTTPException) as err:
        kb.restore_collection(uuid.uuid4(), db=db)
    assert err.value.status_code == 404


def test_purge_collection_sets_purged_at_but_leaves_the_row_and_its_data_alone():
    # With the company's Knowledge base retention box on (read by keep_after_purge; its own cases are in test_retention.py).
    collection_id = uuid.uuid4()
    collection = MagicMock(id=collection_id, deleted_at=datetime.now(timezone.utc), purged_at=None)
    db = MagicMock()
    db.get.return_value = collection

    with patch.object(kb.retention, "keep_after_purge", return_value=True):
        assert kb.purge_collection(collection_id, db=db) is None

    assert collection.purged_at is not None
    db.delete.assert_not_called()
    db.commit.assert_called_once()


def test_purge_collection_404s_when_not_in_the_recycle_bin():
    db = MagicMock()
    db.get.return_value = MagicMock(deleted_at=None, purged_at=None)
    with pytest.raises(HTTPException) as err:
        kb.purge_collection(uuid.uuid4(), db=db)
    assert err.value.status_code == 404


def test_purge_collection_404s_if_already_purged():
    db = MagicMock()
    db.get.return_value = MagicMock(deleted_at=datetime.now(timezone.utc), purged_at=datetime.now(timezone.utc))
    with pytest.raises(HTTPException) as err:
        kb.purge_collection(uuid.uuid4(), db=db)
    assert err.value.status_code == 404


# ---- query ---------------------------------------------------------------------------------------------


def test_query_failure_returns_a_readable_502_and_not_configured_returns_503():
    db = MagicMock()
    db.get.return_value = MagicMock(id=uuid.uuid4(), deleted_at=None)
    payload = SimpleNamespace(query="hello", top_k=3)
    with patch.object(kb, "search_collection", side_effect=RuntimeError("index unreachable")):
        with pytest.raises(HTTPException) as err:
            kb.retrieve(uuid.uuid4(), payload, db=db)
    assert err.value.status_code == 502 and "index unreachable" in err.value.detail
    with patch.object(kb, "search_collection", side_effect=ProviderNotConfigured("pinecone")):
        with pytest.raises(HTTPException) as err:
            kb.retrieve(uuid.uuid4(), payload, db=db)
    assert err.value.status_code == 503
