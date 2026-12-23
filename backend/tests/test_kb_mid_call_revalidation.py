"""Mid-call KB recycle-bin revalidation (app/services/prompt_context.py::live_collection_ids,
app/config.py::kb_mid_call_revalidation_enabled).

The gap this closes: a live call's attached collections (OmniBoundAgent._kb_collection_ids) are resolved once, at
session start, and never refreshed otherwise. A collection someone recycle-bins mid-call would otherwise keep
being searched against live Pinecone data for the rest of that call. Off by default — see the setting's own
docstring — so these tests turn it on explicitly wherever they need it.

Runs test_retention.py's own in-memory-SQLite fixture (`env`, its `_tables`, its `_kb` helper) for the DB-backed
`live_collection_ids` tests, and test_kbcache_agent_wiring.py's fake-agent style for the agent_session wiring tests."""

import uuid
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.config import settings
from app.services import prompt_context
from test_retention import _kb, _tables, env  # noqa: F401  (fixtures/helpers reused by name)

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")


# ---------------------------------------------------------------- live_collection_ids, against a real DB
@pytest.fixture(autouse=True)
def _jwt_secret_for_ci(monkeypatch):
    """CI has no backend/.env, so settings.jwt_secret is None there; the shared `env` fixture issues a JWT for its
    seeded admin as part of its own setup (same gap test_ai_preferences.py and friends work around). Declared with
    no dependency of its own so it is ready before `env` (requested below) ever builds."""
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture(autouse=True)
def _redirect_session(env, monkeypatch):  # noqa: F811  (env is a fixture name, not a redefinition)
    monkeypatch.setattr(prompt_context, "SessionLocal", env.maker)


def test_empty_input_is_a_no_op():
    assert prompt_context.live_collection_ids([]) == ()


def test_drops_a_collection_that_is_now_in_the_recycle_bin(env):
    live_id = _kb(env, name="live")
    gone_id = _kb(env, name="gone", deleted=True)
    assert prompt_context.live_collection_ids([live_id, gone_id]) == (live_id,)


def test_keeps_every_id_when_none_are_deleted(env):
    a, b = _kb(env, name="a"), _kb(env, name="b")
    assert set(prompt_context.live_collection_ids([a, b])) == {a, b}


def test_a_purged_collection_is_dropped_too(env):
    live_id = _kb(env, name="live")
    import datetime as dt

    purged_id = _kb(env, name="purged", purged_at=dt.datetime.now(dt.timezone.utc))
    assert prompt_context.live_collection_ids([live_id, purged_id]) == (live_id,)


def test_fails_open_on_a_db_error(env, monkeypatch):
    bad_id = uuid.uuid4()

    def boom():
        raise RuntimeError("db is down")

    monkeypatch.setattr(prompt_context, "SessionLocal", boom)
    assert prompt_context.live_collection_ids([bad_id]) == (bad_id,)


# ---------------------------------------------------------------- the agent_session wiring (mock-based, no DB)
TENANT, AGENT = uuid.uuid4(), uuid.uuid4()
LIVE, GONE = uuid.uuid4(), uuid.uuid4()


def _agent():
    from app import kbcache

    a = object.__new__(agent_session.OmniBoundAgent)
    a._agent_row = SimpleNamespace(tenant_id=TENANT, id=AGENT)
    a._kb_collection_ids = (LIVE, GONE)
    a._kb_call_cache = kbcache.CallCache()
    a._kb_stats = kbcache.metrics.KbCacheStats()
    return a


def test_off_by_default_never_calls_the_liveness_check(monkeypatch):
    monkeypatch.setattr(agent_session.settings, "kb_mid_call_revalidation_enabled", False)
    a = _agent()
    seen = {}

    async def fake_legacy(query, tenant_id, collection_ids):
        seen["collection_ids"] = collection_ids
        return ("ok",)

    with patch.object(a, "_legacy_kb_search", fake_legacy), patch.object(agent_session, "live_collection_ids") as mock_live:
        import asyncio

        assert asyncio.run(a._run_kb_search("q", TENANT)) == ("ok",)
    mock_live.assert_not_called()
    assert seen["collection_ids"] == (LIVE, GONE)  # unfiltered: the check never ran


def test_on_drops_a_collection_recycle_binned_mid_call(monkeypatch):
    monkeypatch.setattr(agent_session.settings, "kb_mid_call_revalidation_enabled", True)
    a = _agent()
    seen = {}

    async def fake_legacy(query, tenant_id, collection_ids):
        seen["collection_ids"] = collection_ids
        return ("ok",)

    with patch.object(a, "_legacy_kb_search", fake_legacy), patch.object(agent_session, "live_collection_ids", return_value=(LIVE,)) as mock_live:
        import asyncio

        assert asyncio.run(a._run_kb_search("q", TENANT)) == ("ok",)
    mock_live.assert_called_once_with((LIVE, GONE), None)
    assert seen["collection_ids"] == (LIVE,)  # GONE dropped


def test_on_with_nothing_recycled_changes_nothing(monkeypatch):
    monkeypatch.setattr(agent_session.settings, "kb_mid_call_revalidation_enabled", True)
    a = _agent()
    seen = {}

    async def fake_legacy(query, tenant_id, collection_ids):
        seen["collection_ids"] = collection_ids
        return ("ok",)

    with patch.object(a, "_legacy_kb_search", fake_legacy), patch.object(agent_session, "live_collection_ids", return_value=(LIVE, GONE)):
        import asyncio

        asyncio.run(a._run_kb_search("q", TENANT))
    assert seen["collection_ids"] == (LIVE, GONE)
