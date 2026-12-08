"""Real logic tests for the voice "Test Agent" feature (2026-10-01) — a browser joins a real
LiveKit room over WebRTC (no phone/SIP leg) that the production worker is dispatched into, using
`{"test_agent_id": ...}` job metadata to identify which agent to load, distinct from inbound
calling's `{"routing_rule_id": ...}` metadata shape.
"""

import json
import uuid
from unittest.mock import MagicMock, patch

import pytest

livekit_agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
worker = pytest.importorskip("app.livekit.worker")


def test_test_agent_id_parses_real_metadata():
    agent_id = uuid.uuid4()
    metadata = json.dumps({"test_agent_id": str(agent_id)})
    assert worker._test_agent_id_from_job_metadata(metadata) == agent_id


def test_test_agent_id_ignores_inbound_shaped_metadata():
    metadata = json.dumps({"routing_rule_id": str(uuid.uuid4())})
    assert worker._test_agent_id_from_job_metadata(metadata) is None


@pytest.mark.parametrize("bad_metadata", [None, "", "not json", "{}", json.dumps({"test_agent_id": "not-a-uuid"})])
def test_test_agent_id_handles_malformed_metadata_safely(bad_metadata):
    assert worker._test_agent_id_from_job_metadata(bad_metadata) is None


def test_resolve_call_setup_test_session_loads_published_version():
    ctx = MagicMock()
    ctx.job.metadata = json.dumps({"test_agent_id": str(uuid.uuid4())})
    ctx.room.name = "test-abc123"

    fake_db = MagicMock()
    fake_agent = MagicMock(deleted_at=None, name="HIT_Outbound")
    fake_db.get.return_value = fake_agent

    with patch.object(worker, "SessionLocal", return_value=fake_db), patch.object(
        worker.agent_versions, "resolve_effective_agent"
    ) as resolve_mock:
        db, call_id, agent_row, caller_phone, is_test, caller_name = worker._resolve_call_setup(ctx, None)

    assert is_test is True
    assert agent_row is fake_agent
    assert caller_phone is None
    assert call_id is not None  # synthetic local id, just must exist for logging
    resolve_mock.assert_called_once_with(fake_db, fake_agent)


def test_resolve_call_setup_test_session_missing_agent_returns_none():
    ctx = MagicMock()
    ctx.job.metadata = json.dumps({"test_agent_id": str(uuid.uuid4())})
    ctx.room.name = "test-abc123"

    fake_db = MagicMock()
    fake_db.get.return_value = None

    with patch.object(worker, "SessionLocal", return_value=fake_db):
        db, call_id, agent_row, caller_phone, is_test, caller_name = worker._resolve_call_setup(ctx, None)

    assert agent_row is None
    assert is_test is False
