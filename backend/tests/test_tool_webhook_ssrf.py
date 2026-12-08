"""The webhook-Tool SSRF gap (dev_related_docs/security-checklist.md §1.1): a Tool's webhook URL
is the one outbound HTTP call this app made with no check against internal/private/cloud-metadata
addresses, even though the same guard (app/services/webhook_security.py) already protected
Integrations webhooks. Now validated at save time (app/routers/tools.py) and again at call time
(app/services/tool_webhook.py, the real send a live call and the Studio "Test" button both use)."""

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.models.tool import Tool
from app.routers import tools as tools_router
from app.schemas.tool import ToolCreate, ToolUpdate
from app.services import tool_webhook
from app.services.webhook_security import WebhookUrlError

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


@pytest.fixture(autouse=True)
def _allow_by_default(monkeypatch):
    """Keeps the "should succeed" cases hermetic (no real DNS lookup); tests of the refusal path
    install their own rejecting stub."""
    monkeypatch.setattr(tools_router, "validate_webhook_url", lambda url: None)


def _tool(**overrides):
    now = datetime.now(timezone.utc)
    defaults = dict(
        id=uuid.uuid4(), name="send_update", description="", http_method="POST",
        url="https://hooks.example.com/abc", headers=[], parameters=[], timeout_ms=10000,
        created_at=now, updated_at=now,
    )
    defaults.update(overrides)
    # spec=Tool (not a bare MagicMock): a bare mock auto-creates ANY attribute including the
    # camelCase alias (tool.httpMethod), which pydantic's from_attributes lookup then finds before
    # it would fall back to the real snake_case field — exactly what a real ORM object can't do.
    tool = MagicMock(spec=Tool)
    for k, v in defaults.items():
        setattr(tool, k, v)
    return tool


# ---------- save-time validation (app/routers/tools.py) ----------


def test_create_tool_allows_a_public_url():
    db = MagicMock()

    def _refresh(obj):  # stands in for what a real flush/refresh would populate
        obj.id = uuid.uuid4()
        obj.created_at = obj.updated_at = datetime.now(timezone.utc)

    db.refresh.side_effect = _refresh
    out = tools_router.create_tool(ToolCreate(name="x", url="https://hooks.example.com/abc", httpMethod="POST"), db=db)
    assert out.url == "https://hooks.example.com/abc"


def test_create_tool_refuses_a_private_url(monkeypatch):
    def _reject(url):
        raise WebhookUrlError("That host points at a private address.")

    monkeypatch.setattr(tools_router, "validate_webhook_url", _reject)
    with pytest.raises(HTTPException) as exc_info:
        tools_router.create_tool(ToolCreate(name="x", url="http://169.254.169.254/latest/meta-data", httpMethod="GET"), db=MagicMock())
    assert exc_info.value.status_code == 422


def test_update_tool_only_revalidates_when_the_url_actually_changes(monkeypatch):
    calls = []
    monkeypatch.setattr(tools_router, "validate_webhook_url", lambda url: calls.append(url))
    db = MagicMock()
    tool = _tool()
    db.get.return_value = tool

    tools_router.update_tool(tool.id, ToolUpdate(name="renamed"), db=db)
    assert calls == []  # url untouched — no need to re-resolve it
    assert tool.name == "renamed"

    tools_router.update_tool(tool.id, ToolUpdate(url="https://new.example.com/hook"), db=db)
    assert calls == ["https://new.example.com/hook"]
    assert tool.url == "https://new.example.com/hook"


def test_update_tool_refuses_a_new_private_url(monkeypatch):
    def _reject(url):
        raise WebhookUrlError("private")

    monkeypatch.setattr(tools_router, "validate_webhook_url", _reject)
    db = MagicMock()
    db.get.return_value = _tool()
    with pytest.raises(HTTPException) as exc_info:
        tools_router.update_tool(uuid.uuid4(), ToolUpdate(url="http://localhost:9000/hook"), db=db)
    assert exc_info.value.status_code == 422


# ---------- call-time validation (app/services/tool_webhook.py) — defense in depth ----------


class _FakeResponse:
    status_code = 200
    text = "ok"


class _FakeAsyncClient:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def request(self, *args, **kwargs):
        return _FakeResponse()


async def test_call_tool_webhook_validates_before_making_the_request(monkeypatch):
    calls = []
    monkeypatch.setattr(tool_webhook, "validate_webhook_url", lambda url: calls.append(url))
    monkeypatch.setattr(tool_webhook.httpx, "AsyncClient", lambda **kw: _FakeAsyncClient())

    result = await tool_webhook.call_tool_webhook(
        url="https://example.com/hook", http_method="POST", headers={}, timeout_ms=1000, arguments={}
    )

    assert calls == ["https://example.com/hook"]
    assert result["status"] == 200


async def test_call_tool_webhook_raises_when_validation_refuses(monkeypatch):
    def _reject(url):
        raise WebhookUrlError("private address")

    monkeypatch.setattr(tool_webhook, "validate_webhook_url", _reject)
    with pytest.raises(WebhookUrlError):
        await tool_webhook.call_tool_webhook(
            url="http://169.254.169.254/latest/meta-data", http_method="GET", headers={}, timeout_ms=1000, arguments={}
        )
