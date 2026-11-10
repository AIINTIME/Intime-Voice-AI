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


# ---------- caller ID on the transfer leg (production: 403 Forbidden when none was presented) ----------

def _from_user(req):
    return req.sip_from_header.values.user if req.HasField("sip_from_header") else None


def _req_with(from_number=None, **overrides):
    from app.schemas.call_transfer import CallTransfer
    from app.services import livekit_dispatch

    cid = uuid.uuid4()
    return livekit_dispatch.build_transfer_dial_request(
        room_name="call-x", call_id=cid, transfer=CallTransfer.model_validate({**_transfer(), **overrides}),
        caller_phone="+919000000001", trunk_id=None, from_number=from_number,
    )


def test_agent_caller_id_presents_the_agents_outbound_number():
    assert _from_user(_req_with(from_number="+918000000002")) == "+918000000002"


def test_agent_caller_id_unset_when_no_outbound_number_is_known():
    assert _from_user(_req_with(from_number=None)) is None


def test_saved_caller_option_is_ignored_the_agents_number_is_always_shown():
    # The option was removed from Agent Studio; older transfers saved as "caller" must still present the agent's number.
    assert _from_user(_req_with(from_number="+918000000002", displayedCallerId="caller")) == "+918000000002"
    assert _from_user(_req_with(from_number=None, displayedCallerId="caller")) is None  # never the customer's number


def _patch_route(monkeypatch, outbound, inbound):
    from app.services import livekit_inbound

    monkeypatch.setattr(livekit_inbound, "resolve_outbound_caller_number", lambda db, agent_id: outbound)
    monkeypatch.setattr(livekit_inbound, "resolve_inbound_number", lambda db, agent_id: inbound)
    monkeypatch.setattr(livekit_inbound, "resolve_outbound_trunk_id", lambda db, number: "ST_vobiz" if number else None)


def test_transfer_dial_route_returns_outbound_number_and_trunk(monkeypatch):
    _patch_route(monkeypatch, "+918000000002", "+918000000003")
    assert agent_session._transfer_dial_route(None, SimpleNamespace(id=uuid.uuid4())) == ("+918000000002", "ST_vobiz")


def test_transfer_dial_route_inbound_only_agent_uses_its_inbound_number(monkeypatch):
    _patch_route(monkeypatch, None, "+918000000003")
    assert agent_session._transfer_dial_route(None, SimpleNamespace(id=uuid.uuid4())) == ("+918000000003", "ST_vobiz")


def test_transfer_dial_route_no_numbers_at_all(monkeypatch):
    _patch_route(monkeypatch, None, None)
    assert agent_session._transfer_dial_route(None, SimpleNamespace(id=uuid.uuid4())) == (None, None)


def test_transfer_dial_route_logs_its_source(monkeypatch, caplog):
    _patch_route(monkeypatch, None, "+918000000003")
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        agent_session._transfer_dial_route(None, SimpleNamespace(id=uuid.uuid4()))
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "LIVEKIT_TRANSFER_ROUTE source=inbound from=****0003" in text and "8000000003" not in text.replace("****0003", "")


def test_transfer_dial_route_never_raises(monkeypatch):
    from app.services import livekit_inbound

    def boom(db, agent_id):
        raise RuntimeError("db down")

    monkeypatch.setattr(livekit_inbound, "resolve_outbound_caller_number", boom)
    assert agent_session._transfer_dial_route(None, SimpleNamespace(id=uuid.uuid4())) == (None, None)


async def test_requested_log_shows_trunk_and_masked_from_number(monkeypatch, caplog):
    async def dial(**kw):
        assert kw["from_number"] == "+918000000002"

    fn, _ = _capture_transfer_tool(monkeypatch, dial)  # built with trunk "ST_t"; add a from number below
    from app.schemas.call_transfer import CallTransfer

    captured = {}
    monkeypatch.setattr(agent_session.agents.llm, "function_tool", lambda f, *, raw_schema: captured.setdefault("fn", f))
    agent_session._make_transfer_tool(
        CallTransfer.model_validate(_transfer()), session=_Say(), room=SimpleNamespace(name="call-x"),
        call_id=uuid.uuid4(), caller_phone="+919000000001", trunk_id="ST_t", from_number="+918000000002",
    )
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        await captured["fn"]({})
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "trunk=ST_t" in text and "from=****0002" in text and "8000000002" not in text
