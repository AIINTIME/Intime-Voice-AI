"""Mock-based logic tests for real Integrations (2026-10-14) — confirms the new "Connect
External" entity is genuinely separate from Tools (its own table), that agent_ids correctly
resolves to real agent names, and that "Test" fires a real webhook call via the same
call_tool_webhook function Tools already proved. No real DB/HTTP calls.
"""

import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException

from app.models.integration import Integration
from app.routers import integrations as integrations_router
from app.schemas.integration import IntegrationCreate, IntegrationHeader


def _integration(**kw):
    now = datetime.now(timezone.utc)
    defaults = dict(
        id=uuid.uuid4(),
        name="n8n Lead Sync",
        url="https://n8n.example.com/webhook/leads",
        headers=[],
        agent_ids=[],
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


# --- test_integration: real webhook call reused from Tools -----------------------------------


@pytest.mark.asyncio
async def test_test_integration_calls_the_real_webhook_function():
    integration = _integration(headers=[{"key": "X-Key", "value": "secret"}])
    db = MagicMock()
    db.get.return_value = integration

    fake_result = {"status": 200, "latency_ms": 42, "body": "ok", "response": MagicMock()}
    with patch.object(integrations_router, "call_tool_webhook", new=AsyncMock(return_value=fake_result)) as mock_call:
        response = await integrations_router.test_integration(integration.id, db=db)

    mock_call.assert_called_once_with(
        url=integration.url, http_method="POST", headers={"X-Key": "secret"}, timeout_ms=10000, arguments={}
    )
    assert response.ok is True
    assert response.status == 200


@pytest.mark.asyncio
async def test_test_integration_reports_failure_without_raising():
    integration = _integration()
    db = MagicMock()
    db.get.return_value = integration

    with patch.object(integrations_router, "call_tool_webhook", new=AsyncMock(side_effect=RuntimeError("timeout"))):
        response = await integrations_router.test_integration(integration.id, db=db)

    assert response.ok is False
    assert response.error == "timeout"


@pytest.mark.asyncio
async def test_test_integration_404s_when_missing():
    db = MagicMock()
    db.get.return_value = None
    with pytest.raises(HTTPException) as exc_info:
        await integrations_router.test_integration(uuid.uuid4(), db=db)
    assert exc_info.value.status_code == 404
