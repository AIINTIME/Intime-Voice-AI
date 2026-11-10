"""Call Transfer diagnostics: tool naming, the 'offered' log line, and the conversation-item handler not choking on
non-message items (AgentHandoff / FunctionCall had no `text_content` and logged an error on every call)."""

import logging
import uuid
from types import SimpleNamespace

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


def _transfer(name="Sales team", enabled=True):
    return {
        "name": name, "description": "d", "destinationMode": "static", "phoneNumber": "+919830012345",
        "phoneFormat": "e164", "extension": "", "handoffMode": "warm", "sipMethod": "invite",
        "displayedCallerId": "agent", "ringDurationSec": 30, "customSipHeaders": [],
        "talkWhileWaiting": False, "talkWhileWaitingMessage": "", "enabled": enabled,
    }


def test_tool_name_for_transfer():
    assert agent_session.tool_name_for_transfer("Sales team") == "transfer_to_sales_team"
    assert agent_session.tool_name_for_transfer("  Hot-line #1 ") == "transfer_to_hot_line__1"
    assert agent_session.tool_name_for_transfer("transfer_call") == "transfer_to_transfer_call"


def test_mask_number_keeps_only_last_four_digits():
    assert agent_session._mask_number("+91 98300 12345") == "****2345"
    assert agent_session._mask_number("") == "(none)"
    assert agent_session._mask_number(None) == "(none)"


def test_build_transfer_tools_logs_offered_and_skips_disabled(monkeypatch, caplog):
    made = []
    monkeypatch.setattr(
        agent_session, "_make_transfer_tool", lambda t, **kw: made.append(t.name) or SimpleNamespace(name=t.name)
    )
    agent_row = SimpleNamespace(id=uuid.uuid4(), call_transfers=[_transfer("Sales team"), _transfer("Old", enabled=False)])
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        tools = agent_session.build_transfer_tools(agent_row, session=None, room=None, call_id=uuid.uuid4(), caller_phone=None)
    assert made == ["Sales team"] and len(tools) == 1
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "LIVEKIT_TRANSFERS_OFFERED saved=2 enabled=1" in text and "transfer_to_sales_team" in text
    assert "9830012345" not in text  # no phone numbers in the offered line


def test_build_transfer_tools_with_none_configured_logs_zero(caplog):
    agent_row = SimpleNamespace(id=uuid.uuid4(), call_transfers=None)
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        assert agent_session.build_transfer_tools(agent_row, session=None, room=None, call_id=uuid.uuid4(), caller_phone=None) == []
    assert "LIVEKIT_TRANSFERS_OFFERED saved=0 enabled=0 tools=[]" in " ".join(r.getMessage() for r in caplog.records)


class _FakeSession:
    def __init__(self):
        self.handlers = {}

    def on(self, event, cb=None):
        def deco(fn):
            self.handlers.setdefault(event, []).append(fn)
            return fn
        return deco(cb) if cb else deco


def test_item_handler_ignores_items_without_text_content():
    session = _FakeSession()
    events = []
    agent_session.attach_call_diagnostics(session, uuid.uuid4(), events_log=events)
    # attach_call_diagnostics registers one conversation_item_added handler (the transcript recorder registers its own elsewhere).
    handler = session.handlers["conversation_item_added"][0]
    handoff = SimpleNamespace()  # like AgentHandoff / FunctionCall: no `role`, no `text_content`
    handler(SimpleNamespace(item=handoff))  # must not raise
    assert events == []
    handler(SimpleNamespace(item=SimpleNamespace(role="user", text_content="hi", id="x")))
    assert events and events[0]["data"] == {"role": "user", "content": "hi"}


# ---------- bridge transfer waits for the human to answer ----------

def _dial_request(trunk_id=None, **overrides):
    from app.schemas.call_transfer import CallTransfer
    from app.services import livekit_dispatch

    transfer = CallTransfer.model_validate({**_transfer(), **overrides})
    call_id = uuid.uuid4()
    req = livekit_dispatch.build_transfer_dial_request(
        room_name=f"call-{call_id}", call_id=call_id, transfer=transfer, caller_phone="+91999", trunk_id=trunk_id
    )
    return req, call_id


def test_bridge_request_waits_until_answered_and_uses_given_trunk():
    req, call_id = _dial_request(trunk_id="ST_call_trunk", ringDurationSec=25)
    assert req.wait_until_answered is True  # without this LiveKit returns once the INVITE is sent, whoever answers
    assert req.sip_trunk_id == "ST_call_trunk"
    assert req.sip_call_to == "+919830012345"
    assert req.participant_identity == f"transfer-{call_id}"
    assert req.ringing_timeout.seconds == 25


def test_bridge_request_falls_back_to_default_trunk(monkeypatch):
    from app.services import livekit_dispatch

    monkeypatch.setattr(livekit_dispatch.settings, "livekit_sip_trunk_id", "ST_default")
    req, _ = _dial_request(trunk_id=None)
    assert req.sip_trunk_id == "ST_default"


class _Say:
    def __init__(self):
        self.said = []

    def say(self, text, allow_interruptions=False):
        self.said.append(text)


def _capture_transfer_tool(monkeypatch, dial, **overrides):
    from app.schemas.call_transfer import CallTransfer

    captured = {}

    def fake_function_tool(fn, *, raw_schema):
        captured["fn"] = fn
        return fn

    monkeypatch.setattr(agent_session.agents.llm, "function_tool", fake_function_tool)
    monkeypatch.setattr(agent_session.livekit_dispatch, "dial_transfer_participant", dial)
    session = _Say()
    agent_session._make_transfer_tool(
        CallTransfer.model_validate({**_transfer(), **overrides}),
        session=session, room=SimpleNamespace(name="call-x"), call_id=uuid.uuid4(), caller_phone="+91999", trunk_id="ST_t",
    )
    return captured["fn"], session


async def test_success_connects_once_and_never_redials(monkeypatch):
    calls = []

    async def dial(**kw):
        calls.append(kw)

    fn, session = _capture_transfer_tool(monkeypatch, dial)
    first = await fn({})
    assert "answered" in first and len(calls) == 1 and calls[0]["trunk_id"] == "ST_t"
    assert session.said == ["One moment please, I'm connecting you."]  # holding line while it rings
    second = await fn({})  # the model pressed it again
    assert "already on the call" in second and len(calls) == 1


async def test_configured_waiting_message_replaces_default(monkeypatch):
    async def dial(**kw):
        return None

    fn, session = _capture_transfer_tool(monkeypatch, dial, talkWhileWaiting=True, talkWhileWaitingMessage="Please hold.")
    await fn({})
    assert session.said == ["Please hold."]


async def test_unanswered_transfer_raises_tool_error_and_can_retry(monkeypatch):
    attempts = []

    async def dial(**kw):
        attempts.append(1)
        if len(attempts) == 1:
            raise RuntimeError("SIP call failed: 486 Busy Here")

    fn, _ = _capture_transfer_tool(monkeypatch, dial)
    with pytest.raises(agent_session.agents.llm.ToolError) as exc:
        await fn({})
    assert "486 Busy Here" in str(exc.value)
    assert "answered" in await fn({})  # a failure must not block a later successful retry
    assert len(attempts) == 2
