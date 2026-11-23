import pytest
"""Tests for enforcing "Restrict Outbound Window" on every call-placement path, not just the
scheduler poller (2026-10-13). `within_outbound_window`/`describe_outbound_window` were hoisted
from scheduler.py into call_guard.py so outbound.py and scheduled_calls.py's dial_or_queue could
share the exact same logic the poller already used correctly. No real DB/LiveKit calls; mirrors
tests/test_recording.py's and tests/test_agent_routing_rules.py's mocking approach.
"""

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from app.services import call_guard
from app.routers import outbound as outbound_router
from app.routers import scheduled_calls

pytestmark = pytest.mark.usefixtures("legacy_tenancy")

from app.models.tenant import DEFAULT_TENANT_ID  # noqa: E402
from app.services.api_keys import CallCaller  # noqa: E402

CALLER = CallCaller(tenant_id=DEFAULT_TENANT_ID)  # the tenant the outbound route acts in


def _agent(**kw):
    defaults = dict(
        id=uuid.uuid4(),
        restrict_outbound_window=False,
        outbound_timezone="Asia/Kolkata",
        outbound_hours=None,
    )
    defaults.update(kw)
    agent = MagicMock()
    for k, v in defaults.items():
        setattr(agent, k, v)
    return agent


def _hours(day: str, start: str, end: str, enabled: bool = True):
    return [{"day": day, "enabled": enabled, "start": start, "end": end}]


# A fixed, known instant: Wednesday 2026-10-14 12:00 UTC == 17:30 IST.
WED_NOON_UTC = datetime(2026, 10, 14, 12, 0, tzinfo=timezone.utc)


# --- call_guard.within_outbound_window ---------------------------------------------------------


def test_disabled_agent_always_within_window():
    agent = _agent(restrict_outbound_window=False, outbound_hours=_hours("wed", "00:00", "00:01"))
    assert call_guard.within_outbound_window(agent, WED_NOON_UTC) is True


def test_no_agent_always_within_window():
    assert call_guard.within_outbound_window(None, WED_NOON_UTC) is True


def test_enabled_within_todays_window():
    agent = _agent(restrict_outbound_window=True, outbound_hours=_hours("wed", "09:00", "20:00"))
    assert call_guard.within_outbound_window(agent, WED_NOON_UTC) is True


def test_enabled_outside_todays_window():
    agent = _agent(restrict_outbound_window=True, outbound_hours=_hours("wed", "18:00", "20:00"))
    assert call_guard.within_outbound_window(agent, WED_NOON_UTC) is False


def test_enabled_todays_entry_explicitly_disabled():
    agent = _agent(restrict_outbound_window=True, outbound_hours=_hours("wed", "00:00", "23:59", enabled=False))
    assert call_guard.within_outbound_window(agent, WED_NOON_UTC) is False


def test_enabled_no_entry_for_today_fails_open():
    agent = _agent(restrict_outbound_window=True, outbound_hours=_hours("thu", "09:00", "20:00"))
    assert call_guard.within_outbound_window(agent, WED_NOON_UTC) is True


def test_enabled_invalid_timezone_fails_open():
    agent = _agent(
        restrict_outbound_window=True, outbound_timezone="Not/AZone", outbound_hours=_hours("wed", "18:00", "20:00")
    )
    assert call_guard.within_outbound_window(agent, WED_NOON_UTC) is True


def test_describe_outbound_window_mentions_hours_and_timezone():
    agent = _agent(restrict_outbound_window=True, outbound_hours=_hours("wed", "18:00", "20:00"))
    with patch.object(call_guard, "datetime") as mock_dt:
        mock_dt.now.return_value = WED_NOON_UTC.astimezone(call_guard.ZoneInfo("Asia/Kolkata"))
        message = call_guard.describe_outbound_window(agent)
    assert "18:00" in message and "20:00" in message and "Asia/Kolkata" in message


# --- outbound.py::trigger_outbound_call (immediate single call) --------------------------------


def test_check_outbound_window_blocks_when_outside_hours():
    agent_id = uuid.uuid4()
    agent = _agent(id=agent_id, restrict_outbound_window=True, outbound_hours=_hours("wed", "18:00", "20:00"))

    with patch.object(outbound_router, "SessionLocal") as mock_session_local:
        db = MagicMock()
        db.get.return_value = agent
        mock_session_local.return_value = db
        with patch.object(call_guard, "datetime") as mock_dt:
            mock_dt.now.return_value = WED_NOON_UTC
            allowed, reason = outbound_router._check_outbound_window(CALLER, agent_id)

    assert allowed is False
    assert reason is not None


def test_check_outbound_window_allows_when_disabled():
    agent_id = uuid.uuid4()
    agent = _agent(id=agent_id, restrict_outbound_window=False)

    with patch.object(outbound_router, "SessionLocal") as mock_session_local:
        db = MagicMock()
        db.get.return_value = agent
        mock_session_local.return_value = db
        allowed, reason = outbound_router._check_outbound_window(CALLER, agent_id)

    assert allowed is True
    assert reason is None


def test_check_outbound_window_fails_open_when_agent_missing():
    with patch.object(outbound_router, "SessionLocal") as mock_session_local:
        db = MagicMock()
        db.get.return_value = None
        mock_session_local.return_value = db
        allowed, reason = outbound_router._check_outbound_window(CALLER, uuid.uuid4())

    assert allowed is True
    assert reason is None


# --- scheduled_calls.py::dial_or_queue (shared by Contact-based + CSV-based bulk calling) ------


def test_dial_or_queue_queues_instead_of_dialing_when_outside_window():
    agent_id = uuid.uuid4()
    agent = _agent(id=agent_id, restrict_outbound_window=True, outbound_hours=_hours("wed", "18:00", "20:00"))

    db = MagicMock()
    db.get.return_value = agent

    with (
        patch.object(scheduled_calls, "within_outbound_window", return_value=False) as mock_window,
        patch.object(scheduled_calls, "reserve_call_slot") as mock_reserve,
        patch.object(scheduled_calls.livekit_dispatch, "place_call_sync") as mock_place_call,
    ):
        result, dialed = scheduled_calls.dial_or_queue(
            db,
            agent_id=agent_id,
            from_number="+911234567890",
            phone="+919876543210",
            contact_id=None,
            caller_name="Alice",
            immediate=True,
            scheduled_at=None,
            dialed_this_request=0,
        )

    mock_window.assert_called_once_with(agent)
    mock_reserve.assert_not_called()
    mock_place_call.assert_not_called()
    assert result.status == "queued"
    assert "calling hours" in result.error
    assert dialed == 0


def test_dial_or_queue_proceeds_normally_when_within_window():
    agent_id = uuid.uuid4()
    agent = _agent(id=agent_id, restrict_outbound_window=False)

    db = MagicMock()
    db.get.return_value = agent

    with (
        patch.object(scheduled_calls, "reserve_call_slot", return_value=True),
        patch.object(scheduled_calls.livekit_dispatch, "place_call_sync", return_value={"request_uuid": "r1"}),
    ):
        result, dialed = scheduled_calls.dial_or_queue(
            db,
            agent_id=agent_id,
            from_number="+911234567890",
            phone="+919876543210",
            contact_id=None,
            caller_name="Alice",
            immediate=True,
            scheduled_at=None,
            dialed_this_request=0,
        )

    assert result.status == "placed"
    assert dialed == 1
