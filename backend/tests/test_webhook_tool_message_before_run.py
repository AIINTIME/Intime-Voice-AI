"""Real behavioral tests for the "message before tool runs" fix (2026-10-14): webhook Tools
(Agent Studio -> Tools tab, n8n/Make.com/etc.) saved a messageBeforeToolRuns field but the live-call
code never spoke it. This mirrors the already-proven Call Transfers talk_while_waiting mechanism
(session.say(), fire-and-forget) right before the webhook request.
"""

import uuid
from types import SimpleNamespace

import pytest

agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


class _FakeSession:
    def __init__(self):
        self.said: list[str] = []

    def say(self, text, allow_interruptions=False):
        self.said.append(text)


def _make_tool_row(**overrides):
    defaults = dict(
        id=uuid.uuid4(),
        name="trigger_make_automation",
        description="Sends the lead to Make.com",
        http_method="POST",
        url="https://hooks.example.com/abc",
        headers=[],
        parameters=[],
        timeout_ms=10000,
    )
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


async def _fake_call_tool_webhook(**kwargs):
    response = SimpleNamespace(raise_for_status=lambda: None)
    return {"response": response, "body": "ok"}


def _capture_raw_call(monkeypatch):
    """_make_webhook_tool always ends by wrapping its inner `_call` coroutine with
    agents.llm.function_tool(_call, raw_schema=...). Replacing that one call with an identity
    capture lets these tests exercise the real inner function without depending on whatever
    private attribute name the installed livekit-agents version stores it under internally."""
    captured = {}

    def _fake_function_tool(fn, *, raw_schema):
        captured["fn"] = fn
        captured["raw_schema"] = raw_schema
        return fn

    monkeypatch.setattr(agent_session.agents.llm, "function_tool", _fake_function_tool)
    return captured


async def test_speaks_configured_message_before_calling_webhook(monkeypatch):
    monkeypatch.setattr(agent_session, "call_tool_webhook", _fake_call_tool_webhook)
    captured = _capture_raw_call(monkeypatch)
    session = _FakeSession()
    tool_row = _make_tool_row()

    agent_session._make_webhook_tool(
        tool_row, session=session, message_before_tool_runs="One moment while I log this."
    )
    await captured["fn"]({})

    assert session.said == ["One moment while I log this."]


async def test_no_message_configured_means_no_say_call(monkeypatch):
    monkeypatch.setattr(agent_session, "call_tool_webhook", _fake_call_tool_webhook)
    captured = _capture_raw_call(monkeypatch)
    session = _FakeSession()
    tool_row = _make_tool_row()

    agent_session._make_webhook_tool(tool_row, session=session, message_before_tool_runs=None)
    await captured["fn"]({})

    assert session.said == []


def test_build_custom_tools_threads_message_from_tool_configs(monkeypatch):
    tool_row = _make_tool_row()

    class _FakeScalars:
        def __init__(self, rows):
            self._rows = rows

        def all(self):
            return self._rows

    class _FakeDb:
        def scalars(self, _stmt):
            return _FakeScalars([tool_row])

    agent_row = SimpleNamespace(
        tenant_id=uuid.uuid4(),
        tool_configs=[
            {"toolId": str(tool_row.id), "messageBeforeToolRuns": "Hang on a second.", "enabled": True}
        ]
    )
    session = _FakeSession()

    captured = {}

    def _fake_make_webhook_tool(row, *, session, message_before_tool_runs, **_extra):
        captured["message"] = message_before_tool_runs
        return "a-real-tool"

    monkeypatch.setattr(agent_session, "_make_webhook_tool", _fake_make_webhook_tool)

    result = agent_session.build_custom_tools(agent_row, _FakeDb(), session=session)

    assert result == ["a-real-tool"]
    assert captured["message"] == "Hang on a second."


def test_build_custom_tools_no_configs_returns_empty(monkeypatch):
    class _FakeDb:
        def scalars(self, _stmt):  # pragma: no cover - must never be called
            raise AssertionError("should not query when there are no enabled configs")

    agent_row = SimpleNamespace(tool_configs=None)
    assert agent_session.build_custom_tools(agent_row, _FakeDb(), session=_FakeSession()) == []
