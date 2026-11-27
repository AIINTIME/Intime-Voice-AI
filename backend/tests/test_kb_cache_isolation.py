"""Confirms the subtle bug the KB namespace-isolation fix would otherwise reintroduce through
caching: `agent_session.py::_cached_kb_search_texts`'s lru_cache key must include collection_ids,
or the identical query text asked against two different agents with two different attached
collections could be served one collection's cached answer for the other's query.

Requires the real `livekit-agents` package (not installed in the project's default dev venv) —
skipped automatically if unavailable, same convention as tests/test_stt_fallback_mode.py.
"""

import uuid
from unittest.mock import patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session")


def test_cache_key_includes_collection_ids_not_just_query():
    agent_session._cached_kb_search_texts.cache_clear()
    collection_a = (uuid.uuid4(),)
    collection_b = (uuid.uuid4(),)

    def fake_search_collection(db, collection_id, query, top_k, tenant_id=None):
        if collection_id == collection_a[0]:
            return [{"id": "a#0", "text": "answer from A", "source": "a.txt", "score": 1.0}]
        return [{"id": "b#0", "text": "answer from B", "source": "b.txt", "score": 1.0}]

    with patch.object(agent_session.kb_retrieval, "search_collection", side_effect=fake_search_collection):
        result_a = agent_session._cached_kb_search_texts("same question", 5, collection_a)
        result_b = agent_session._cached_kb_search_texts("same question", 5, collection_b)

    assert result_a == ("answer from A",)
    assert result_b == ("answer from B",)
    assert result_a != result_b


def test_cache_key_includes_the_tenant():
    """A tenant on its own Pinecone index is searched there, so the same question for the same collection id under a
    different tenant must never be answered from the first tenant's cache entry."""
    agent_session._cached_kb_search_texts.cache_clear()
    collection = (uuid.uuid4(),)
    tenant_a, tenant_b = uuid.uuid4(), uuid.uuid4()
    seen: list = []

    def fake_search_collection(db, collection_id, query, top_k, tenant_id=None):
        seen.append(tenant_id)
        return [{"id": "x#0", "text": f"answer for {tenant_id}", "source": "a.txt", "score": 1.0}]

    with patch.object(agent_session.kb_retrieval, "search_collection", side_effect=fake_search_collection):
        a = agent_session._cached_kb_search_texts("same question", 5, collection, tenant_a)
        b = agent_session._cached_kb_search_texts("same question", 5, collection, tenant_b)
        a_again = agent_session._cached_kb_search_texts("same question", 5, collection, tenant_a)

    assert seen == [tenant_a, tenant_b]  # tenant A's repeat was a cache hit, tenant B was a separate search
    assert a != b and a == a_again
