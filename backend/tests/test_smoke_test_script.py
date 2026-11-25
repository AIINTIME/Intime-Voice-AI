"""scripts/smoke_test.py — the post-deploy WebRTC-dispatch check (see its own module docstring
for why this exists and why it's not a real PSTN call). Mocks the LiveKit API and DB entirely —
no real network/credentials touched, same mock-based approach as test_recording.py."""

import os
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402

from scripts import smoke_test  # noqa: E402


async def test_skips_cleanly_when_livekit_is_not_configured(monkeypatch):
    monkeypatch.setattr(
        smoke_test.livekit_dispatch,
        "_require_configured",
        MagicMock(side_effect=smoke_test.livekit_dispatch.LiveKitNotConfigured()),
    )
    assert await smoke_test.main() == 0


async def test_skips_cleanly_when_no_agent_exists(monkeypatch):
    monkeypatch.setattr(smoke_test.livekit_dispatch, "_require_configured", MagicMock())
    fake_session = MagicMock()
    fake_session.__enter__.return_value.scalar.return_value = None
    monkeypatch.setattr(smoke_test, "SessionLocal", MagicMock(return_value=fake_session))
    assert await smoke_test.main() == 0


def _agent():
    return SimpleNamespace(id=uuid.uuid4(), name="Test Agent", deleted_at=None)


def _with_agent(monkeypatch, agent):
    monkeypatch.setattr(smoke_test.livekit_dispatch, "_require_configured", MagicMock())
    fake_session = MagicMock()
    fake_session.__enter__.return_value.scalar.return_value = agent
    monkeypatch.setattr(smoke_test, "SessionLocal", MagicMock(return_value=fake_session))

    fake_token_response = SimpleNamespace(url="wss://example", token="x", room_name="test-abc123")
    monkeypatch.setattr(
        "app.routers.agents.build_test_call_token", AsyncMock(return_value=fake_token_response)
    )


async def test_passes_when_a_participant_joins_before_the_timeout(monkeypatch):
    agent = _agent()
    _with_agent(monkeypatch, agent)

    fake_lk_api = MagicMock()
    fake_lk_api.room.list_participants = AsyncMock(
        return_value=SimpleNamespace(participants=[SimpleNamespace(identity="agent-worker-1")])
    )
    fake_lk_api.room.delete_room = AsyncMock()
    fake_lk_api.aclose = AsyncMock()
    monkeypatch.setattr(smoke_test.livekit_dispatch, "build_lk_api", MagicMock(return_value=fake_lk_api))

    assert await smoke_test.main() == 0
    fake_lk_api.room.delete_room.assert_awaited_once()  # cleaned up even on success


async def test_fails_when_nothing_joins_before_the_timeout(monkeypatch):
    agent = _agent()
    _with_agent(monkeypatch, agent)
    monkeypatch.setattr(smoke_test, "JOIN_TIMEOUT_SECONDS", 0.01)
    monkeypatch.setattr(smoke_test, "POLL_INTERVAL_SECONDS", 0.01)

    fake_lk_api = MagicMock()
    fake_lk_api.room.list_participants = AsyncMock(return_value=SimpleNamespace(participants=[]))
    fake_lk_api.room.delete_room = AsyncMock()
    fake_lk_api.aclose = AsyncMock()
    monkeypatch.setattr(smoke_test.livekit_dispatch, "build_lk_api", MagicMock(return_value=fake_lk_api))

    assert await smoke_test.main() == 1
    fake_lk_api.room.delete_room.assert_awaited_once()  # cleaned up even on failure


async def test_cleans_up_the_room_even_if_delete_itself_fails(monkeypatch):
    """A broken cleanup call must never turn a real pass/fail result into an unhandled crash."""
    agent = _agent()
    _with_agent(monkeypatch, agent)
    monkeypatch.setattr(smoke_test, "JOIN_TIMEOUT_SECONDS", 0.01)
    monkeypatch.setattr(smoke_test, "POLL_INTERVAL_SECONDS", 0.01)

    fake_lk_api = MagicMock()
    fake_lk_api.room.list_participants = AsyncMock(
        return_value=SimpleNamespace(participants=[SimpleNamespace(identity="agent-worker-1")])
    )
    fake_lk_api.room.delete_room = AsyncMock(side_effect=RuntimeError("room already gone"))
    fake_lk_api.aclose = AsyncMock()
    monkeypatch.setattr(smoke_test.livekit_dispatch, "build_lk_api", MagicMock(return_value=fake_lk_api))

    assert await smoke_test.main() == 0  # the join itself still succeeded
    fake_lk_api.aclose.assert_awaited_once()
