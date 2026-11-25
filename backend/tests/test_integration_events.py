"""Mock-based tests for outbound Integration event delivery (no real DB, network or DNS beyond IP
literals): signing, payload building, who gets which event, retry policy, the signed send, and the
SSRF guard on webhook URLs.
"""

import hashlib
import hmac
import json
import socket
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.config import settings
from app.services import integration_events as ie
from app.services.webhook_security import WebhookUrlError, validate_webhook_url


# ---------------------------------------------------------------- helpers


TENANT = uuid.uuid4()


def _integration(**kw):
    defaults = dict(
        id=uuid.uuid4(),
        tenant_id=TENANT,
        enabled=True,
        events=list(ie.EVENT_TYPES),
        agent_ids=[],
        include_transcript=False,
        include_recording=False,
    )
    defaults.update(kw)
    return SimpleNamespace(**defaults)


def _call(**kw):
    defaults = dict(
        id=uuid.uuid4(),
        tenant_id=TENANT,
        agent_id=uuid.uuid4(),
        contact_id=None,
        direction="outbound",
        disposition="completed",
        started_at=datetime(2026, 11, 2, 10, 0, tzinfo=timezone.utc),
        ended_at=datetime(2026, 11, 2, 10, 3, tzinfo=timezone.utc),
        duration_sec=180,
        breach_tags=[],
        recording_url="recordings/x.mp3",
        ad_hoc_caller_name="Asha",
        ad_hoc_caller_phone="+911234567890",
        extracted_data={"interested": "yes"},
        evaluation_result=None,
        transcript=[{"role": "user", "content": "hello"}],
    )
    defaults.update(kw)
    return SimpleNamespace(**defaults)


def _db_returning(integrations):
    db = MagicMock()
    db.scalars.return_value.all.return_value = integrations
    return db


# ---------------------------------------------------------------- signing


def test_sign_body_matches_documented_scheme():
    body = b'{"a":1}'
    header = ie.sign_body("whsec_test", body, 1_700_000_000)
    expected = hmac.new(b"whsec_test", b"1700000000." + body, hashlib.sha256).hexdigest()
    assert header == f"t=1700000000,v1={expected}"


def test_signing_secret_format():
    secret = ie.new_signing_secret()
    assert secret.startswith("whsec_") and len(secret) > 20
    assert secret != ie.new_signing_secret()


# ---------------------------------------------------------------- payloads


def test_call_data_includes_transcript_only_when_opted_in():
    db = MagicMock()
    db.get.return_value = None  # no agent / contact rows needed for this check
    without = ie.build_call_data(db, _call(), include_transcript=False)
    with_t = ie.build_call_data(db, _call(), include_transcript=True)
    assert "transcript" not in without
    assert with_t["transcript"] == [{"role": "user", "content": "hello"}]
    assert without["call"]["hasRecording"] is True
    assert "recordingUrl" not in without  # presigned link is added at send time, never stored


def test_call_data_falls_back_to_ad_hoc_caller_and_reports_previous_disposition():
    db = MagicMock()
    db.get.return_value = None
    data = ie.build_call_data(db, _call(), include_transcript=False, previous_disposition="completed")
    assert data["call"]["callerName"] == "Asha"
    assert data["previousDisposition"] == "completed"
    assert data["contact"] is None and data["agent"] is None


def test_sample_envelope_is_marked_not_live():
    sample = ie.build_sample_envelope()
    assert sample["livemode"] is False
    assert sample["type"] == ie.EVENT_CALL_ENDED


# ---------------------------------------------------------------- who gets what


def test_matching_respects_enabled_events_and_agent_scope():
    agent = uuid.uuid4()
    other = uuid.uuid4()
    everyone = _integration()
    scoped_yes = _integration(agent_ids=[str(agent)])
    scoped_no = _integration(agent_ids=[str(other)])
    wrong_event = _integration(events=[ie.EVENT_LEAD_QUALIFIED])
    db = _db_returning([everyone, scoped_yes, scoped_no, wrong_event])  # `enabled` is filtered in SQL

    matched = ie.matching_integrations(db, _call(agent_id=agent), ie.EVENT_CALL_ENDED)
    assert matched == [everyone, scoped_yes]


def test_scoped_integration_ignores_calls_with_no_agent():
    scoped = _integration(agent_ids=[str(uuid.uuid4())])
    assert ie.matching_integrations(_db_returning([scoped]), _call(agent_id=None), ie.EVENT_CALL_ENDED) == []


def test_emit_queues_one_delivery_per_match(monkeypatch):
    db = MagicMock()
    db.execute.return_value.first.return_value = (uuid.uuid4(),)  # RETURNING gave a row: inserted
    monkeypatch.setattr(ie, "matching_integrations", lambda db_, call, ev: [_integration(), _integration()])
    monkeypatch.setattr(ie, "build_call_data", lambda *a, **k: {"call": {}})
    assert ie.emit_call_event(db, _call(), ie.EVENT_CALL_ENDED, dedupe=True) == 2
    assert db.execute.call_count == 2


def test_emit_counts_nothing_when_dedupe_swallows_the_insert(monkeypatch):
    db = MagicMock()
    db.execute.return_value.first.return_value = None  # ON CONFLICT DO NOTHING hit: no row returned
    monkeypatch.setattr(ie, "matching_integrations", lambda db_, call, ev: [_integration()])
    monkeypatch.setattr(ie, "build_call_data", lambda *a, **k: {})
    assert ie.emit_call_event(db, _call(), ie.EVENT_CALL_ENDED, dedupe=True) == 0


def test_emit_never_raises_into_the_callers_transaction(monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("db exploded")

    monkeypatch.setattr(ie, "matching_integrations", boom)
    assert ie.emit_call_event(MagicMock(), _call(), ie.EVENT_CALL_ENDED) == 0


def test_disposition_change_events(monkeypatch):
    sent = []
    monkeypatch.setattr(ie, "emit_call_event", lambda db, call, ev, **kw: sent.append(ev) or 1)

    assert ie.emit_disposition_change(MagicMock(), _call(disposition="completed"), "completed") == 0
    assert sent == []  # unchanged -> nothing

    ie.emit_disposition_change(MagicMock(), _call(disposition="Follow-up Needed"), "completed")
    assert sent == [ie.EVENT_DISPOSITION_CHANGED]

    sent.clear()
    ie.emit_disposition_change(MagicMock(), _call(disposition="Qualified Lead"), "completed")
    assert sent == [ie.EVENT_DISPOSITION_CHANGED, ie.EVENT_LEAD_QUALIFIED]


# ---------------------------------------------------------------- retry policy


def _result(status, retryable=False, error=None):
    return ie.SendResult(status=status, error=error, latency_ms=5, retryable=retryable)


def test_success_is_final():
    assert ie.decide_after_attempt(1, _result(200)) == ("success", None)


def test_server_errors_retry_with_increasing_backoff():
    delays = [ie.decide_after_attempt(n, _result(503, retryable=True, error="HTTP 503"))[1].total_seconds() for n in range(1, 6)]
    assert delays == [60, 300, 1800, 7200, 43200]


def test_gives_up_after_max_attempts():
    status, delay = ie.decide_after_attempt(ie.MAX_ATTEMPTS, _result(500, retryable=True, error="HTTP 500"))
    assert (status, delay) == ("failed", None)


def test_client_errors_fail_immediately():
    assert ie.decide_after_attempt(1, _result(404, retryable=False, error="HTTP 404")) == ("failed", None)


def test_manual_retry_resets_the_attempt_budget():
    delivery = SimpleNamespace(status="failed", attempts=6, next_attempt_at=None, error="HTTP 500", delivered_at=None)
    ie.retry_delivery(delivery)
    assert (delivery.status, delivery.attempts, delivery.error) == ("pending", 0, None)
    assert delivery.next_attempt_at is not None


# ---------------------------------------------------------------- the signed send


class _FakeClient:
    sent: dict = {}
    status_code = 200

    def __init__(self, *a, **k):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def post(self, url, content, headers):
        _FakeClient.sent = {"url": url, "content": content, "headers": headers}
        return SimpleNamespace(status_code=_FakeClient.status_code, text="ok")


@pytest.mark.asyncio
async def test_send_signed_posts_a_verifiable_signature_and_our_headers_win(monkeypatch):
    monkeypatch.setattr(ie, "validate_webhook_url", lambda url: None)
    monkeypatch.setattr(ie.httpx, "AsyncClient", _FakeClient)
    _FakeClient.status_code = 200
    envelope = ie.build_envelope(ie.EVENT_CALL_ENDED, {"call": {"id": "c1"}})

    result = await ie.send_signed(
        url="https://example.com/hook",
        headers={"Authorization": "Bearer t", "X-Omnibound-Event": "spoofed"},
        secret="whsec_abc",
        envelope=envelope,
        delivery_id="del-1",
    )

    assert result.ok
    sent = _FakeClient.sent
    assert sent["headers"]["Authorization"] == "Bearer t"  # user's own header passes through
    assert sent["headers"]["X-Omnibound-Event"] == ie.EVENT_CALL_ENDED  # ...but can't spoof ours
    assert sent["headers"]["X-Omnibound-Delivery"] == "del-1"
    assert json.loads(sent["content"]) == envelope

    parts = dict(p.split("=", 1) for p in sent["headers"]["X-Omnibound-Signature"].split(","))
    expected = hmac.new(b"whsec_abc", f"{parts['t']}.".encode() + sent["content"], hashlib.sha256).hexdigest()
    assert parts["v1"] == expected


@pytest.mark.asyncio
async def test_send_signed_marks_5xx_retryable_and_4xx_not(monkeypatch):
    monkeypatch.setattr(ie, "validate_webhook_url", lambda url: None)
    monkeypatch.setattr(ie.httpx, "AsyncClient", _FakeClient)
    env = ie.build_envelope(ie.EVENT_CALL_ENDED, {})
    for status, retryable in ((500, True), (429, True), (408, True), (404, False), (401, False)):
        _FakeClient.status_code = status
        r = await ie.send_signed(url="https://x.test/h", headers={}, secret="s", envelope=env)
        assert (r.ok, r.retryable) == (False, retryable), status


@pytest.mark.asyncio
async def test_send_signed_refuses_an_unsafe_url_without_a_request(monkeypatch):
    def reject(url):
        raise WebhookUrlError("private address")

    monkeypatch.setattr(ie, "validate_webhook_url", reject)
    monkeypatch.setattr(ie.httpx, "AsyncClient", MagicMock(side_effect=AssertionError("must not connect")))
    r = await ie.send_signed(url="http://10.0.0.1/x", headers={}, secret="s", envelope=ie.build_envelope("e", {}))
    assert not r.ok and not r.retryable and "private" in r.error


# ---------------------------------------------------------------- SSRF guard


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.com/x",
        "http://127.0.0.1:9000/hook",
        "http://localhost/hook",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.1.2.3/x",
        "http://[::1]/x",
        "https://user:pass@93.184.216.34/x",
    ],
)
def test_unsafe_webhook_urls_are_rejected(monkeypatch, url):
    monkeypatch.setattr(settings, "integrations_allow_private_urls", False)
    with pytest.raises(WebhookUrlError):
        validate_webhook_url(url)


def test_public_ip_is_accepted(monkeypatch):
    monkeypatch.setattr(settings, "integrations_allow_private_urls", False)
    validate_webhook_url("https://93.184.216.34/webhook")  # example.com's address; no DNS needed


def test_dev_flag_allows_private_urls_but_still_checks_the_scheme(monkeypatch):
    monkeypatch.setattr(settings, "integrations_allow_private_urls", True)
    validate_webhook_url("http://localhost:9000/hook")
    with pytest.raises(WebhookUrlError):
        validate_webhook_url("file:///etc/passwd")


def test_unresolvable_host_is_a_clear_error(monkeypatch):
    monkeypatch.setattr(settings, "integrations_allow_private_urls", False)

    def fail(*a, **k):
        raise socket.gaierror("nope")

    monkeypatch.setattr(socket, "getaddrinfo", fail)
    with pytest.raises(WebhookUrlError, match="resolve"):
        validate_webhook_url("https://does-not-exist.invalid/x")


def test_hostname_resolving_to_a_private_address_is_rejected(monkeypatch):
    monkeypatch.setattr(settings, "integrations_allow_private_urls", False)
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: [(socket.AF_INET, 0, 0, "", ("10.0.0.5", 443))])
    with pytest.raises(WebhookUrlError, match="private"):
        validate_webhook_url("https://innocent-looking.example/x")


# ---------------------------------------------------------------- schema


def test_integration_schema_rejects_unknown_events():
    from pydantic import ValidationError

    from app.schemas.integration import IntegrationCreate

    with pytest.raises(ValidationError):
        IntegrationCreate(name="n", url="https://x.test", events=["call.exploded"])
    ok = IntegrationCreate(name="n", url="https://x.test", events=["lead.qualified", "lead.qualified"])
    assert ok.events == ["lead.qualified"]  # de-duplicated
    assert ok.include_transcript is False and ok.include_recording is False  # privacy-safe defaults
