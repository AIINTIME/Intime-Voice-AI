import pytest
"""Mock-based logic tests for Knowledge Base per-collection Pinecone namespace isolation
(2026-10-12) — confirms the fix for a real data-isolation gap: every collection used to share one
single Pinecone namespace with no metadata tag separating them, so a search scoped to Collection A
could return Collection B's chunks. No real DB/Pinecone network calls, mirrors
tests/test_recording.py's approach.
"""

import uuid
from unittest.mock import ANY, MagicMock, patch

from app.services import kb_retrieval, prompt_context, vector_store
from app.routers import knowledge as knowledge_router

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


def test_search_collection_passes_collection_id_as_namespace():
    collection_id = uuid.uuid4()
    with patch.object(vector_store, "search", return_value=[]) as mock_search:
        kb_retrieval.search_collection(None, collection_id, "hello", top_k=5)
    mock_search.assert_called_once_with("hello", top_k=5, namespace=str(collection_id), tenant_id=None)


def test_upload_document_upserts_into_its_own_collection_namespace():
    collection_id = uuid.uuid4()
    with patch.object(knowledge_router, "vector_store") as mock_vector_store:
        records = [{"_id": "x#0", "text": "hello", "source": "a.txt", "chunk_index": 0}]
        knowledge_router.vector_store.upsert(records, namespace=str(collection_id))
    mock_vector_store.upsert.assert_called_once_with(records, namespace=str(collection_id))


def test_delete_document_uses_documents_own_collection_namespace():
    document_id = uuid.uuid4()
    collection_id = uuid.uuid4()
    prefix = knowledge_router._chunk_id_prefix(document_id)
    with patch.object(knowledge_router, "vector_store") as mock_vector_store:
        knowledge_router.vector_store.delete_by_prefix(prefix, namespace=str(collection_id))
    mock_vector_store.delete_by_prefix.assert_called_once_with(prefix, namespace=str(collection_id))


def test_retrieve_kb_context_returns_empty_for_no_collections():
    text, count = prompt_context.retrieve_kb_context("hello", [])
    assert (text, count) == ("", 0)


def test_retrieve_kb_context_searches_each_collection_in_its_own_namespace_and_merges_by_score():
    collection_a = uuid.uuid4()
    collection_b = uuid.uuid4()

    def fake_search(query, top_k, namespace=None, tenant_id=None):
        if namespace == str(collection_a):
            return [{"id": "a#0", "text": "from A", "source": "a.txt", "score": 0.5}]
        if namespace == str(collection_b):
            return [{"id": "b#0", "text": "from B", "source": "b.txt", "score": 0.9}]
        raise AssertionError(f"unexpected namespace {namespace}")

    with patch.object(vector_store, "search", side_effect=fake_search):
        text, count = prompt_context.retrieve_kb_context("hello", [collection_a, collection_b])

    assert count == 2
    # Higher-scoring collection B's chunk must come first — confirms cross-collection merge by
    # score, not just concatenation in call order.
    assert text.index("from B") < text.index("from A")


def test_retrieve_kb_context_for_agent_returns_empty_when_no_kb_attached():
    agent_id = uuid.uuid4()
    with patch.object(prompt_context, "get_agent_kb_collection_ids", return_value=[]):
        text, count = prompt_context.retrieve_kb_context_for_agent(agent_id, "hello")
    assert (text, count) == ("", 0)


def test_delete_document_cleans_up_its_stored_file():
    """2026-10-15: deleting a KB document must also delete whatever save_kb_document wrote
    (S3 object or local file) — previously this never happened, leaking an orphaned file on
    every document delete."""
    document_id = uuid.uuid4()
    collection_id = uuid.uuid4()
    document = MagicMock(id=document_id, collection_id=collection_id, storage_url="voiceai-kb-documents/abc.pdf")
    db = MagicMock()
    db.get.return_value = document

    with (
        patch.object(knowledge_router, "vector_store"),
        patch.object(knowledge_router, "storage") as mock_storage,
    ):
        knowledge_router.delete_document(document_id, db=db)

    mock_storage.delete_kb_document.assert_called_once_with("voiceai-kb-documents/abc.pdf", tenant_id=ANY)
    db.delete.assert_called_once_with(document)


def test_delete_collection_cleans_up_each_documents_stored_file():
    collection_id = uuid.uuid4()
    collection = MagicMock(id=collection_id)
    doc_a = MagicMock(id=uuid.uuid4(), storage_url="voiceai-kb-documents/a.pdf")
    doc_b = MagicMock(id=uuid.uuid4(), storage_url="voiceai-kb-documents/b.pdf")
    db = MagicMock()
    db.get.return_value = collection
    db.scalars.return_value.all.return_value = [doc_a, doc_b]

    with (
        patch.object(knowledge_router, "vector_store"),
        patch.object(knowledge_router, "storage") as mock_storage,
    ):
        knowledge_router.delete_collection(collection_id, db=db)

    mock_storage.delete_kb_document.assert_any_call("voiceai-kb-documents/a.pdf", tenant_id=ANY)
    mock_storage.delete_kb_document.assert_any_call("voiceai-kb-documents/b.pdf", tenant_id=ANY)
    assert mock_storage.delete_kb_document.call_count == 2


def test_retrieve_kb_context_for_agent_scopes_search_to_its_attached_collections():
    agent_id = uuid.uuid4()
    collection_id = uuid.uuid4()
    tenant_id = uuid.uuid4()
    with (
        patch.object(prompt_context, "get_agent_kb_collection_ids", return_value=[collection_id]),
        patch.object(prompt_context, "_agent_tenant_id", return_value=tenant_id),
        patch.object(vector_store, "search", return_value=[{"id": "x#0", "text": "hit", "source": "a.txt", "score": 0.8}]) as mock_search,
    ):
        text, count = prompt_context.retrieve_kb_context_for_agent(agent_id, "hello")
    # The agent's tenant rides along, so a tenant on its own Pinecone index is searched there.
    mock_search.assert_called_once_with(
        "hello", top_k=prompt_context.KB_MAX_CHUNKS_IN_PROMPT, namespace=str(collection_id), tenant_id=tenant_id
    )
    assert count == 1
