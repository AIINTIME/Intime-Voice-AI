"""Mock-based logic tests for real Integrations (2026-10-14) — confirms the "Connect External"
entity is genuinely separate from Tools (its own table), that agent_ids correctly resolves to real
agent names, and (updated 2026-11-02, with outbound event delivery) that "Test" sends a signed
sample event through app.services.integration_events.send_signed — the same code a real delivery
uses. No real DB/HTTP/DNS calls (the URL safety check is stubbed; it has its own tests in
test_integration_events.py).
"""

import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException

from app.models.integration import Integration
from app.routers import integrations as integrations_router
from app.schemas.integration import IntegrationCreate, IntegrationHeader
from app.services import integration_events
from app.services.webhook_security import WebhookUrlError

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


@pytest.fixture(autouse=True)
def _no_dns(monkeypatch):
    """create/update validate the URL, which resolves its host — keep these tests hermetic."""
    monkeypatch.setattr(integrations_router, "validate_webhook_url", lambda url: None)


def _integration(**kw):
    now = datetime.now(timezone.utc)
    defaults = dict(
        id=uuid.uuid4(),
        name="n8n Lead Sync",
        url="https://n8n.example.com/webhook/leads",
        headers=[],
        agent_ids=[],
        enabled=True,
        events=list(integration_events.EVENT_TYPES),
        include_transcript=False,
        include_recording=False,
        signing_secret="whsec_testsecret",
        kind="webhook",
        config={},
        secrets_enc=None,
        created_at=now,
        updated_at=now,
    )
    defaults.update(kw)
    integration = MagicMock(spec=Integration)
    for k, v in defaults.items():
        setattr(integration, k, v)
    return integration


# --- _to_out: resolves agent_ids to real agent names --------------------------------------------


def test_to_out_resolves_agent_names_from_ids():
    agent_id = uuid.uuid4()
    integration = _integration(agent_ids=[str(agent_id)])
    db = MagicMock()
    db.scalars.return_value.all.return_value = ["HIT_Outbound"]

    out = integrations_router._to_out(db, integration)

    assert out.agent_names == ["HIT_Outbound"]
    assert out.agent_ids == [agent_id]


def test_to_out_empty_agent_ids_means_no_names_resolved():
    integration = _integration(agent_ids=[])
    db = MagicMock()

    out = integrations_router._to_out(db, integration)

    assert out.agent_names == []
    db.scalars.assert_not_called()


# --- create_integration ---------------------------------------------------------------------


def test_create_integration_stores_agent_ids_as_strings():
    agent_id = uuid.uuid4()
    payload = IntegrationCreate(
        name="Salesforce via n8n",
        url="https://n8n.example.com/webhook/sf",
        headers=[IntegrationHeader(key="Authorization", value="Bearer abc")],
        agent_ids=[agent_id],
    )
    db = MagicMock()
    db.refresh.side_effect = lambda obj: (
        setattr(obj, "id", obj.id or uuid.uuid4()),
        setattr(obj, "created_at", obj.created_at or datetime.now(timezone.utc)),
        setattr(obj, "updated_at", obj.updated_at or datetime.now(timezone.utc)),
    )
    db.scalars.return_value.all.return_value = ["HIT_Outbound"]

    out = integrations_router.create_integration(payload, db=db)

    added = db.add.call_args[0][0]
    assert added.agent_ids == [str(agent_id)]
    assert added.headers == [{"key": "Authorization", "value": "Bearer abc"}]
    assert out.name == "Salesforce via n8n"
    # New integrations get a signing secret, every event, and the privacy-safe opt-in defaults.
    assert added.signing_secret.startswith("whsec_")
    assert added.events == list(integration_events.EVENT_TYPES)
    assert added.enabled is True
    assert added.include_transcript is False and added.include_recording is False


def test_create_integration_rejects_an_unsafe_url_with_a_clear_422(monkeypatch):
    def refuse(url):
        raise WebhookUrlError("That URL points at a private or internal address")

    monkeypatch.setattr(integrations_router, "validate_webhook_url", refuse)
    db = MagicMock()
    with pytest.raises(HTTPException) as exc_info:
        integrations_router.create_integration(IntegrationCreate(name="x", url="http://10.0.0.1/hook"), db=db)
    assert exc_info.value.status_code == 422
    assert "private" in exc_info.value.detail
    db.add.assert_not_called()


# --- delete / update 404s --------------------------------------------------------------------


def test_delete_integration_404s_when_missing():
    db = MagicMock()
    db.get.return_value = None
    with pytest.raises(HTTPException) as exc_info:
        integrations_router.delete_integration(uuid.uuid4(), db=db)
    assert exc_info.value.status_code == 404


def test_update_integration_404s_when_missing():
    db = MagicMock()
    db.get.return_value = None
    with pytest.raises(HTTPException) as exc_info:
        from app.schemas.integration import IntegrationUpdate

        integrations_router.update_integration(uuid.uuid4(), IntegrationUpdate(name="x"), db=db)
    assert exc_info.value.status_code == 404


# --- test_integration: a signed sample event through the real delivery code ---------------------


@pytest.mark.asyncio
async def test_test_integration_sends_a_signed_sample_event():
    integration = _integration(headers=[{"key": "X-Key", "value": "secret"}])
    db = MagicMock()
    db.get.return_value = integration

    sent = integration_events.SendResult(status=200, error=None, latency_ms=42, body="ok")
    with patch.object(integration_events, "send_signed", new=AsyncMock(return_value=sent)) as mock_send:
        response = await integrations_router.test_integration(integration.id, db=db)

    kwargs = mock_send.call_args.kwargs
    assert kwargs["url"] == integration.url
    assert kwargs["headers"] == {"X-Key": "secret"}
    assert kwargs["secret"] == "whsec_testsecret"
    assert kwargs["envelope"]["livemode"] is False  # clearly a test, not a real call
    assert response.ok is True
    assert response.status == 200
    assert response.latency_ms == 42


@pytest.mark.asyncio
async def test_test_integration_reports_failure_without_raising():
    integration = _integration()
    db = MagicMock()
    db.get.return_value = integration

    failed = integration_events.SendResult(status=None, error="timeout", latency_ms=10_000, retryable=True)
    with patch.object(integration_events, "send_signed", new=AsyncMock(return_value=failed)):
        response = await integrations_router.test_integration(integration.id, db=db)

    assert response.ok is False
    assert response.error == "timeout"


@pytest.mark.asyncio
async def test_test_integration_creates_a_missing_signing_secret():
    integration = _integration(signing_secret=None)  # an older row from before signing existed
    db = MagicMock()
    db.get.return_value = integration

    sent = integration_events.SendResult(status=200, error=None, latency_ms=1)
    with patch.object(integration_events, "send_signed", new=AsyncMock(return_value=sent)) as mock_send:
        await integrations_router.test_integration(integration.id, db=db)

    assert integration.signing_secret.startswith("whsec_")
    assert mock_send.call_args.kwargs["secret"] == integration.signing_secret
    db.commit.assert_called()


@pytest.mark.asyncio
async def test_test_integration_404s_when_missing():
    db = MagicMock()
    db.get.return_value = None
    with pytest.raises(HTTPException) as exc_info:
        await integrations_router.test_integration(uuid.uuid4(), db=db)
    assert exc_info.value.status_code == 404
