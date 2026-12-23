"""The live call hook for the Knowledge Base search cache (app/livekit/agent_session.py::OmniBoundAgent._kb_search_task).

Switched off (either switch false): the search is the old per process lru_cache, timed (source "legacy"). Switched on: it goes through
app/kbcache with the agent's own tenant, agent id, collections, call memory and counters. Needs the real livekit-agents package, skipped
without it (same convention as tests/test_kb_cache_isolation.py)."""

import asyncio
import uuid
from types import SimpleNamespace
from unittest.mock import patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session")

from app import kbcache  # noqa: E402
from app.config import settings  # noqa: E402

TENANT, AGENT, COLLECTION = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()


def _agent():
    a = object.__new__(agent_session.OmniBoundAgent)
    a._agent_row = SimpleNamespace(tenant_id=TENANT, id=AGENT)
    a._kb_collection_ids = (COLLECTION,)
    a._kb_call_cache = kbcache.CallCache()
    a._kb_stats = kbcache.metrics.KbCacheStats()
    return a


def _fake_collection_search(db, collection_id, query, top_k, tenant_id=None):
    return [{"id": "a#0", "text": "gym and pool", "source": "a.pdf", "score": 0.9}]


def test_switched_off_uses_the_old_cache_and_still_times_the_search(monkeypatch):
    monkeypatch.setattr(settings, "voice_cache_enabled", False)
    agent_session._cached_kb_search_texts.cache_clear()
    a = _agent()

    async def go():
        with patch.object(agent_session.kb_retrieval, "search_collection", side_effect=_fake_collection_search):
            return await a._kb_search_task("what amenities does project a have")

    assert asyncio.run(go()) == ("gym and pool",)
    assert a._kb_stats.sources["legacy"] == 1


def test_one_switch_is_not_enough(monkeypatch):
    monkeypatch.setattr(settings, "voice_cache_enabled", True)
    monkeypatch.setattr(settings, "voice_exact_cache_enabled", False)
    assert kbcache.active() is False


def test_switched_on_goes_through_the_shared_cache_with_the_agents_own_identity(monkeypatch):
    monkeypatch.setattr(settings, "voice_cache_enabled", True)
    monkeypatch.setattr(settings, "voice_exact_cache_enabled", True)
    seen = {}

    async def fake_search_texts(**kwargs):
        seen.update(kwargs)
        return ("from the cache",)

    monkeypatch.setattr(kbcache, "search_texts", fake_search_texts)
    a = _agent()

    async def go():
        return await a._kb_search_task("question here")

    assert asyncio.run(go()) == ("from the cache",)
    assert seen["tenant_id"] == TENANT and seen["agent_id"] == AGENT
    assert seen["collection_ids"] == (COLLECTION,)
    assert seen["state"] is a._kb_call_cache and seen["stats"] is a._kb_stats
    assert seen["fetch"] is agent_session._kb_search_results
    assert seen["top_k"] == agent_session.KB_MAX_CHUNKS_IN_PROMPT


def test_the_uncached_search_merges_and_orders_by_score():
    c1, c2 = uuid.uuid4(), uuid.uuid4()

    def fake(db, collection_id, query, top_k, tenant_id=None):
        score = 0.4 if collection_id == c1 else 0.8
        return [{"id": "x", "text": f"text {score}", "score": score}]

    with patch.object(agent_session.kb_retrieval, "search_collection", side_effect=fake):
        results = agent_session._kb_search_results("q", 5, (c1, c2), TENANT)
    assert [r["text"] for r in results] == ["text 0.8", "text 0.4"]
