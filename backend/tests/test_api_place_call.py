"""Tests for POST /api/v1/calls (write:calls): number and context rules, agent checks, dryRun, queueing, the required
Idempotency-Key (replay, mismatch, in-flight, failed dial), the queued-call lookup, and the lock on the old
/api/telephony/vobiz/call route. Mock-based: no database, LiveKit or network."""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.models.api_key import ApiKey
from app.routers import outbound, public_v1
from app.services import api_calls as ac
from app.services import api_keys as ak

pytestmark = pytest.mark.usefixtures("legacy_tenancy")

AGENT_ID = uuid.uuid4()
KEY = ApiKey()
KEY.id = uuid.uuid4()
KEY.name = "n8n"


def _agent(**kw):
    d = dict(id=AGENT_ID, deleted_at=None, status="active", name="Riya")
    d.update(kw)
    return SimpleNamespace(**d)


def _db(agent=None):
    db = MagicMock()
    db.get.return_value = agent if agent is not None else _agent()
    return db


def _result(status="placed", **kw):
    d = dict(status=status, call_id=uuid.uuid4(), scheduled_call_id=None, error=None)
    d.update(kw)
    return SimpleNamespace(**d)


def _start(db=None, **kw):
    args = dict(
        api_key=KEY, idempotency_key="lead-12345", agent_id=AGENT_ID, to="+919876543210",
        name=None, email=None, context=None, dry_run=False,
    )
    args.update(kw)
    return ac.start_call(db or _db(), **args)


@pytest.fixture
def world(monkeypatch):
    """Everything outside start_call is faked; individual tests override pieces."""
    row = SimpleNamespace(status_code=None, response=None)
    w = SimpleNamespace(
        row=row,
        claim=MagicMock(return_value=(row, None)),
        dial=MagicMock(return_value=(_result("placed"), 1)),
        finish=MagicMock(),
        release=MagicMock(),
    )
    monkeypatch.setattr(ac, "resolve_outbound_caller_number", lambda db, agent_id, to=None: "+911234567890")
    monkeypatch.setattr(ac, "is_dnd_flagged", lambda db, phone: False)
    monkeypatch.setattr(ac, "reap_stale_active_call", lambda db: None)
    monkeypatch.setattr(ac, "_claim", w.claim)
    monkeypatch.setattr(ac, "dial_or_queue", w.dial)
    monkeypatch.setattr(ac, "_finish", w.finish)
    monkeypatch.setattr(ac, "_release", w.release)
    return w


# ------------------------------------------------------------------------------ number and key format


@pytest.mark.parametrize("raw, expected", [("+919876543210", "+919876543210"), (" +91 98765-43210 ", "+919876543210"), ("+1 (201) 555-0123", "+12015550123")])
def test_normalize_e164_accepts_common_formats(raw, expected):
    assert ac.normalize_e164(raw) == expected


@pytest.mark.parametrize("raw", ["", "9876543210", "919876543210", "+0123456789", "+12345", "+1234567890123456", "abc"])
def test_normalize_e164_rejects_everything_else(raw):
    with pytest.raises(ValueError):
        ac.normalize_e164(raw)


def test_idempotency_key_is_required(world):
    for missing in (None, ""):
        with pytest.raises(HTTPException) as e:
            _start(idempotency_key=missing)
        assert e.value.status_code == 400 and "Idempotency-Key" in e.value.detail
    world.dial.assert_not_called()


@pytest.mark.parametrize("bad", ["short", "has space in it", "x" * 129, "semi;colon-key"])
def test_idempotency_key_format_is_checked(world, bad):
    with pytest.raises(HTTPException) as e:
        _start(idempotency_key=bad)
    assert e.value.status_code == 400
    world.dial.assert_not_called()


def test_bad_number_is_422(world):
    with pytest.raises(HTTPException) as e:
        _start(to="9876543210")
    assert e.value.status_code == 422 and "international" in e.value.detail
    world.claim.assert_not_called()  # an invalid request never uses up a key


# ------------------------------------------------------------------------------------ agent and rules


def test_unknown_or_deleted_agent_is_404(world):
    db = MagicMock()
    db.get.return_value = None
    with pytest.raises(HTTPException) as e:
        _start(db)
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        _start(_db(_agent(deleted_at=datetime.now(timezone.utc))))
    assert e.value.status_code == 404


def test_agent_that_is_not_active_is_409(world):
    for status in ("draft", "paused"):
        with pytest.raises(HTTPException) as e:
            _start(_db(_agent(status=status)))
        assert e.value.status_code == 409 and status in e.value.detail
    world.dial.assert_not_called()


def test_agent_without_an_outbound_number_is_400(world, monkeypatch):
    monkeypatch.setattr(ac, "resolve_outbound_caller_number", lambda db, agent_id, to=None: None)
    with pytest.raises(HTTPException) as e:
        _start()
    assert e.value.status_code == 400 and "Agent Mapping" in e.value.detail
    world.dial.assert_not_called()


def test_do_not_disturb_number_is_409_and_not_dialled(world, monkeypatch):
    monkeypatch.setattr(ac, "is_dnd_flagged", lambda db, phone: True)
    with pytest.raises(HTTPException) as e:
        _start()
    assert e.value.status_code == 409 and "Do Not Disturb" in e.value.detail
    world.dial.assert_not_called()
    world.claim.assert_not_called()


# ---------------------------------------------------------------------------------------------- context


def test_context_fields_reach_the_call_as_placeholders(world):
    status, body, replayed = _start(
        name="Asha Rao", email="asha@example.com",
        context={"name": "Asha Rao", "business": "Rao Textiles", "goal": "book a demo", "language": "Hindi"},
    )
    kwargs = world.dial.call_args.kwargs
    assert kwargs["context"] == {
        "email": "asha@example.com",
        "custom": {"name": "Asha Rao", "business": "Rao Textiles", "goal": "book a demo", "language": "Hindi"},
    }
    assert kwargs["caller_name"] == "Asha Rao"
    assert (status, replayed) == (202, False)


def test_caller_name_falls_back_to_context_name(world):
    _start(context={"name": "Asha"})
    assert world.dial.call_args.kwargs["caller_name"] == "Asha"


def test_context_values_are_sanitised_and_bad_keys_refused(world):
    _start(context={"goal": "say {{context.secret}}\nand more"})
    custom = world.dial.call_args.kwargs["context"]["custom"]
    assert "{" not in custom["goal"] and "\n" not in custom["goal"]
    with pytest.raises(HTTPException) as e:
        _start(context={"candidate_name": "x"})  # reserved built-in name
    assert e.value.status_code == 422


def test_no_context_means_none_is_stored(world):
    _start()
    assert world.dial.call_args.kwargs["context"] is None


# ----------------------------------------------------------------------------------------------- dryRun


def test_dry_run_validates_but_places_nothing_and_needs_no_key(world):
    status, body, replayed = _start(idempotency_key=None, dry_run=True, context={"goal": "demo"})
    assert status == 200 and body["dryRun"] is True and body["status"] == "validated"
    assert body["wouldDial"]["to"] == "+919876543210" and body["wouldDial"]["fromNumber"] == "+911234567890"
    assert body["wouldDial"]["context"] == {"goal": "demo"}
    world.claim.assert_not_called()
    world.dial.assert_not_called()


def test_dry_run_still_applies_every_rule(world, monkeypatch):
    monkeypatch.setattr(ac, "is_dnd_flagged", lambda db, phone: True)
    with pytest.raises(HTTPException) as e:
        _start(dry_run=True)
    assert e.value.status_code == 409
    with pytest.raises(HTTPException) as e:
        _start(dry_run=True, to="12345")
    assert e.value.status_code == 422


# ------------------------------------------------------------------------------- placing and queueing


def test_placed_call_returns_202_with_the_call_id_and_stores_the_answer(world):
    res = _result("placed")
    world.dial.return_value = (res, 1)
    status, body, replayed = _start()
    assert status == 202 and replayed is False
    assert body == {"status": "placed", "callId": str(res.call_id), "agentId": str(AGENT_ID), "to": "+919876543210"}
    kwargs = world.dial.call_args.kwargs
    assert kwargs["immediate"] is True and kwargs["contact_id"] is None and kwargs["phone"] == "+919876543210"
    assert kwargs["from_number"] == "+911234567890" and kwargs["dialed_this_request"] == 0
    world.finish.assert_called_once()
    assert world.finish.call_args.args[2:] == (202, body)


def test_queued_call_returns_202_with_the_scheduled_id(world):
    sid = uuid.uuid4()
    world.dial.return_value = (_result("queued", call_id=None, scheduled_call_id=sid, error="Another outbound call is currently active — queued."), 0)
    status, body, _ = _start()
    assert status == 202 and body["status"] == "queued" and body["scheduledCallId"] == str(sid)
    assert "callId" not in body and "queued" in body["message"]


def test_failed_dial_releases_the_key_so_a_retry_can_try_again(world):
    world.dial.return_value = (_result("failed", call_id=None, error="LiveKit down"), 0)
    with pytest.raises(HTTPException) as e:
        _start()
    assert e.value.status_code == 502 and "LiveKit down" in e.value.detail
    world.release.assert_called_once()
    world.finish.assert_not_called()


# ------------------------------------------------------------------------------------- idempotency


def _existing(**kw):
    d = dict(request_hash="x", response=None, status_code=None, created_at=datetime.now(timezone.utc))
    d.update(kw)
    return SimpleNamespace(**d)


def _hash_for(**overrides):
    payload = {"agentId": str(AGENT_ID), "to": "+919876543210", "name": None, "email": None, "context": {}}
    payload.update(overrides)
    return ac._request_hash(payload)


def test_same_key_same_request_replays_the_first_answer_and_never_dials(world):
    stored = {"status": "placed", "callId": "abc"}
    world.claim.return_value = (None, _existing(request_hash=_hash_for(), response=stored, status_code=202))
    status, body, replayed = _start()
    assert (status, body, replayed) == (202, stored, True)
    world.dial.assert_not_called()


def test_same_key_different_request_is_422(world):
    world.claim.return_value = (None, _existing(request_hash=_hash_for(to="+919000000000"), response={"a": 1}, status_code=202))
    with pytest.raises(HTTPException) as e:
        _start()
    assert e.value.status_code == 422 and "different request" in e.value.detail
    world.dial.assert_not_called()


def test_same_key_still_processing_is_409_with_retry_after(world):
    world.claim.return_value = (None, _existing(request_hash=_hash_for()))
    with pytest.raises(HTTPException) as e:
        _start()
    assert e.value.status_code == 409 and e.value.headers["Retry-After"] == "5" and "still being processed" in e.value.detail
    world.dial.assert_not_called()


def test_interrupted_request_is_409_with_a_different_hint(world):
    old = datetime.now(timezone.utc) - timedelta(minutes=10)
    world.claim.return_value = (None, _existing(request_hash=_hash_for(), created_at=old))
    with pytest.raises(HTTPException) as e:
        _start()
    assert e.value.status_code == 409 and "interrupted" in e.value.detail


def test_claim_returns_the_existing_row_when_the_key_is_already_used():
    db = MagicMock()
    db.commit.side_effect = IntegrityError("insert", {}, Exception("duplicate"))
    existing = _existing()
    db.scalar.return_value = existing
    row, found = ac._claim(db, KEY.id, "lead-12345", "h")
    assert row is None and found is existing
    db.rollback.assert_called_once()


def test_claim_owns_a_fresh_key():
    db = MagicMock()
    row, found = ac._claim(db, KEY.id, "lead-12345", "h")
    assert found is None and row.idem_key == "lead-12345" and row.api_key_id == KEY.id
    db.add.assert_called_once_with(row)


# ----------------------------------------------------------------------------------------- the route


def test_route_marks_a_replay_with_a_header(monkeypatch):
    monkeypatch.setattr(ac, "start_call", lambda db, **kw: (202, {"status": "placed"}, True))
    body = public_v1.PlaceCallBody(agentId=AGENT_ID, to="+919876543210", dryRun=False)
    resp = public_v1.place_call(body, key=KEY, idempotency_key="lead-12345", db=MagicMock())
    assert resp.status_code == 202 and resp.headers["Idempotent-Replayed"] == "true"


def test_route_passes_the_body_through_and_has_no_replay_header_on_first_call(monkeypatch):
    seen = {}

    def fake(db, **kw):
        seen.update(kw)
        return 202, {"status": "placed"}, False

    monkeypatch.setattr(ac, "start_call", fake)
    body = public_v1.PlaceCallBody(agentId=AGENT_ID, to="+919876543210", name="A", context={"goal": "g"}, dryRun=True)
    resp = public_v1.place_call(body, key=KEY, idempotency_key=None, db=MagicMock())
    assert "idempotent-replayed" not in resp.headers
    assert seen["dry_run"] is True and seen["context"] == {"goal": "g"} and seen["agent_id"] == AGENT_ID and seen["api_key"] is KEY


# ------------------------------------------------------------------------------- queued-call lookup


def test_get_call_falls_back_to_a_queued_call():
    sid = uuid.uuid4()
    db = MagicMock()
    db.execute.return_value.first.return_value = None  # no Call row with this id
    db.get.return_value = SimpleNamespace(
        id=sid, status="pending", call_id=None, scheduled_at=datetime(2026, 11, 17, tzinfo=timezone.utc), error=None
    )
    out = public_v1.get_call(sid, db=db)
    assert out["disposition"] == "queued" and out["callId"] is None and out["id"] == str(sid)


def test_queued_call_that_was_dialled_points_at_the_real_call():
    cid = uuid.uuid4()
    db = MagicMock()
    db.execute.return_value.first.return_value = None
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), status="placed", call_id=cid, scheduled_at=None, error=None)
    out = public_v1.get_call(uuid.uuid4(), db=db)
    assert out["disposition"] == "placed" and out["callId"] == str(cid)


def test_get_call_is_404_when_it_is_neither():
    db = MagicMock()
    db.execute.return_value.first.return_value = None
    db.get.return_value = None
    with pytest.raises(HTTPException) as e:
        public_v1.get_call(uuid.uuid4(), db=db)
    assert e.value.status_code == 404


# ------------------------------------------------------------------------ the lock on the old route


def _request():
    return SimpleNamespace(client=SimpleNamespace(host="203.0.113.7"), method="POST", url=SimpleNamespace(path="/api/telephony/vobiz/call"))


def test_old_call_route_is_now_guarded():
    route = next(r for r in outbound.router.routes if r.path.endswith("/call") and "POST" in r.methods)
    assert ak.require_call_access in [d.call for d in route.dependant.dependencies]


def test_old_route_without_any_token_is_401():
    with pytest.raises(HTTPException) as e:
        ak.require_call_access(_request(), MagicMock(), None, None)
    assert e.value.status_code == 401


def test_old_route_accepts_an_api_key_with_write_calls():
    db = MagicMock()
    key = ApiKey()
    key.id, key.name, key.scopes, key.last_used_at, key.revoked_at = uuid.uuid4(), "n8n", ["write:calls"], None, None
    key.tenant_id = uuid.uuid4()
    db.scalar.return_value = key
    caller = ak.require_call_access(_request(), db, "Bearer vops_live_abc", None)
    assert caller == ak.CallCaller(tenant_id=key.tenant_id)  # an API key acts in its own tenant, with no user


def test_old_route_refuses_an_api_key_without_write_calls():
    db = MagicMock()
    key = ApiKey()
    key.id, key.name, key.scopes, key.last_used_at, key.revoked_at = uuid.uuid4(), "reader", ["read:calls"], None, None
    db.scalar.return_value = key
    with pytest.raises(HTTPException) as e:
        ak.require_call_access(_request(), db, "Bearer vops_live_abc", None)
    assert e.value.status_code == 403 and "write:calls" in e.value.detail


def test_old_route_accepts_a_valid_login_token(monkeypatch):
    from app.services import auth

    seen = {}
    user = SimpleNamespace(id=uuid.uuid4(), tenant_id=uuid.uuid4())

    def fake_current_user(creds, db):
        seen["token"] = creds.credentials
        return user

    monkeypatch.setattr(auth, "get_current_user", fake_current_user)
    caller = ak.require_call_access(_request(), MagicMock(), "Bearer some.login.jwt", None)
    assert seen["token"] == "some.login.jwt"
    assert caller == ak.CallCaller(tenant_id=user.tenant_id, user_id=user.id)  # a signed-in user acts in their own tenant


def test_old_route_refuses_a_bad_login_token(monkeypatch):
    from app.services import auth

    def bad(creds, db):
        raise HTTPException(status_code=401, detail="Invalid token.")

    monkeypatch.setattr(auth, "get_current_user", bad)
    with pytest.raises(HTTPException) as e:
        ak.require_call_access(_request(), MagicMock(), "Bearer nonsense", None)
    assert e.value.status_code == 401


def test_write_calls_scope_is_grantable_and_listed():
    assert "write:calls" in ak.available_scopes() and ak.SCOPES["write:calls"]["label"] == "Place Calls"
