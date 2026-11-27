"""Outbound campaign rules: settings validation, calling window, retry/outcome handling, state machine,
audience classification. Pure functions - no database, no phone. A live end-to-end run covers the engine."""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest

from app.routers.campaigns import _csv_cell
from app.services import campaign_runner as cr

GOOD = dict(window_days=["mon", "tue"], window_start="09:00", window_end="21:00", tz="Asia/Kolkata", max_concurrency=1, max_attempts=2, retry_delay_minutes=60)


def _ok(**kw):
    cr.validate_settings(**{**GOOD, **kw})


def test_good_settings_pass():
    _ok()


@pytest.mark.parametrize(
    "bad",
    [
        dict(window_days=[]),
        dict(window_days=["funday"]),
        dict(window_start="9am"),
        dict(window_start="21:00", window_end="09:00"),
        dict(window_start="09:00", window_end="09:00"),
        dict(window_start="06:00"),  # before the server-wide earliest hour
        dict(window_end="23:00"),  # after the server-wide latest hour
        dict(tz="Mars/Base"),
        dict(max_concurrency=0),
        dict(max_concurrency=999),  # above the account's call limit
        dict(max_attempts=0),
        dict(max_attempts=6),
        dict(retry_delay_minutes=0),
        dict(retry_delay_minutes=5000),
    ],
)
def test_bad_settings_are_refused(bad):
    with pytest.raises(cr.CampaignError):
        _ok(**bad)


def _campaign(**kw):
    base = dict(timezone="Asia/Kolkata", window_days=["mon", "tue", "wed", "thu", "fri"], window_start="09:00", window_end="21:00", status="running", max_attempts=2, retry_delay_minutes=60)
    base.update(kw)
    return SimpleNamespace(**base)


def _ist(y, m, d, hh, mm):
    return datetime(y, m, d, hh, mm, tzinfo=ZoneInfo("Asia/Kolkata")).astimezone(timezone.utc)


MON = (2026, 11, 2)  # a Monday
SAT = (2026, 11, 7)


def test_window_is_checked_in_the_campaigns_timezone_and_day():
    c = _campaign()
    assert cr.window_open(c, _ist(*MON, 12, 0))
    assert cr.window_open(c, _ist(*MON, 9, 0))  # start inclusive
    assert not cr.window_open(c, _ist(*MON, 21, 0))  # end exclusive
    assert not cr.window_open(c, _ist(*MON, 8, 59))
    assert not cr.window_open(c, _ist(*SAT, 12, 0))  # not an allowed day
    # the same instant is a different local time elsewhere: 12:00 IST is 01:30 in New York
    assert not cr.window_open(_campaign(timezone="America/New_York"), _ist(*MON, 12, 0))


def test_server_hour_limits_apply_even_if_a_row_was_edited_in_the_database():
    wide = _campaign(window_start="00:00", window_end="23:59")
    assert not cr.window_open(wide, _ist(*MON, 3, 0))
    assert not cr.window_open(wide, _ist(*MON, 22, 30))
    assert cr.window_open(wide, _ist(*MON, 10, 0))


def test_an_unreadable_timezone_fails_closed():
    assert not cr.window_open(_campaign(timezone="Nope/Nope"), _ist(*MON, 12, 0))


def _cc(attempts=1, status="dialing"):
    return SimpleNamespace(status=status, attempts=attempts, next_attempt_at=None, last_disposition=None)


NOW = datetime(2026, 11, 2, 6, 30, tzinfo=timezone.utc)


@pytest.mark.parametrize("disposition", ["completed", "Qualified Lead", "Voicemail", "Not Interested"])
def test_a_connected_call_completes_the_contact(disposition):
    cc = _cc()
    cr.apply_outcome(cc, _campaign(), disposition, NOW)
    assert cc.status == "completed" and cc.last_disposition == disposition


@pytest.mark.parametrize("disposition", ["no_answer", "failed"])
def test_no_answer_and_failures_retry_after_the_delay_while_attempts_remain(disposition):
    cc = _cc(attempts=1)
    cr.apply_outcome(cc, _campaign(max_attempts=3, retry_delay_minutes=45), disposition, NOW)
    assert cc.status == "pending" and cc.next_attempt_at == NOW + timedelta(minutes=45)


def test_retries_stop_when_attempts_are_used_up():
    cc = _cc(attempts=2)
    cr.apply_outcome(cc, _campaign(max_attempts=2), "no_answer", NOW)
    assert cc.status == "failed" and cc.next_attempt_at is None


@pytest.mark.parametrize("campaign_status", ["stopped", "completed"])
def test_a_finished_or_stopped_campaign_never_retries(campaign_status):
    cc = _cc(attempts=1)
    cr.apply_outcome(cc, _campaign(status=campaign_status, max_attempts=5), "no_answer", NOW)
    assert cc.status == "failed"


def test_a_paused_campaign_still_schedules_the_retry_for_when_it_resumes():
    cc = _cc(attempts=1)
    cr.apply_outcome(cc, _campaign(status="paused"), "failed", NOW)
    assert cc.status == "pending"


@pytest.mark.parametrize(
    "status, action, allowed",
    [
        ("draft", "start", True), ("running", "start", False), ("completed", "start", False),
        ("running", "pause", True), ("paused", "pause", False), ("draft", "pause", False),
        ("paused", "resume", True), ("running", "resume", False), ("stopped", "resume", False),
        ("running", "stop", True), ("paused", "stop", True), ("scheduled", "stop", True),
        ("draft", "stop", False), ("completed", "stop", False), ("stopped", "stop", False),
        ("running", "explode", False),
    ],
)
def test_state_machine(status, action, allowed):
    assert cr.can_transition(status, action) is allowed


def _contact(**kw):
    # tenant_id/pii_encrypted: classify_contact reads phone through app/services/contact_pii.py
    # now (Contact PII encryption), which needs both on any contact-like object; plaintext
    # (pii_encrypted=False) here since these tests aren't about that.
    base = dict(tenant_id=uuid.uuid4(), pii_encrypted=False, phone="+919900000001", dnd_status="clear", consent_status="pending")
    base.update(kw)
    return SimpleNamespace(**base)


def test_contacts_are_classified_for_the_compliance_gate():
    assert cr.classify_contact(_contact(), skip_dnd=True, require_consent=False) is None
    assert cr.classify_contact(_contact(dnd_status="flagged"), skip_dnd=True, require_consent=False) == "dnd"
    assert cr.classify_contact(_contact(dnd_status="flagged"), skip_dnd=False, require_consent=False) is None
    assert cr.classify_contact(_contact(), skip_dnd=True, require_consent=True) == "no_consent"
    assert cr.classify_contact(_contact(consent_status="captured"), skip_dnd=True, require_consent=True) is None
    assert cr.classify_contact(_contact(phone="  "), skip_dnd=True, require_consent=False) == "no_phone"
    # DND wins over a missing consent: the stricter reason is reported first
    assert cr.classify_contact(_contact(dnd_status="flagged"), skip_dnd=True, require_consent=True) == "dnd"


@pytest.mark.parametrize("raw, expected", [("=SUM(A1)", "'=SUM(A1)"), ("+91", "'+91"), ("-1", "'-1"), ("@x", "'@x"), ("Asha", "Asha"), (None, ""), ("", "")])
def test_csv_cells_cannot_run_as_spreadsheet_formulas(raw, expected):
    assert _csv_cell(raw) == expected


def test_call_webhooks_carry_the_campaign_when_the_call_came_from_one():
    import uuid as _uuid
    from unittest.mock import MagicMock

    from app.services import integration_events as ie

    camp_id = _uuid.uuid4()
    call = SimpleNamespace(
        id=_uuid.uuid4(), agent_id=None, contact_id=None, campaign_id=camp_id, direction="outbound", disposition="completed",
        started_at=None, ended_at=None, duration_sec=5, breach_tags=[], recording_url=None,
        ad_hoc_caller_name="A", ad_hoc_caller_phone="+91", extracted_data=None, evaluation_result=None, transcript=None,
    )
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=camp_id, name="Fall push")
    data = ie.build_call_data(db, call, include_transcript=False)
    assert data["campaign"] == {"id": str(camp_id), "name": "Fall push"}

    call.campaign_id = None
    assert "campaign" not in ie.build_call_data(db, call, include_transcript=False)
