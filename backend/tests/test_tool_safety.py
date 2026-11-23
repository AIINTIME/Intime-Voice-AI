"""Agent silent after a Tool was attached: Tool and parameter names must be valid for the LLM API (a name like "Send
WhatsApp Invite" is rejected with a 4xx, the agent says nothing and the session closes), empty webhook answers must not
reach the model as an empty tool result, and session errors must be logged and not left as silence."""

import logging
import re
import uuid
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.schemas.tool import ToolCreate, ToolOut, ToolUpdate
from app.services import tool_names

LLM_NAME = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


# ---------- names (pure) ----------

@pytest.mark.parametrize("raw,expected", [
    ("Send WhatsApp Invite", "send_whatsapp_invite"),
    ("Check (Prod)!", "check_prod"),
    ("1st tool", "tool_1st_tool"),
    ("  already_fine  ", "already_fine"),
    ("order-status", "order-status"),
    ("Café Lookup", "caf_lookup"),
])
def test_tool_name_is_always_a_name_the_llm_accepts(raw, expected):
    assert tool_names.tool_name(raw) == expected and LLM_NAME.match(tool_names.tool_name(raw))


def test_an_empty_or_symbol_only_name_still_gets_a_valid_name_at_call_time():
    assert tool_names.tool_name("") == "tool" and tool_names.tool_name("!!!") == "tool"


def test_names_are_unique_per_call_and_never_clash_with_built_in_tools():
    used: set[str] = set()
    assert [tool_names.tool_name("Send Invite", used) for _ in range(3)] == ["send_invite", "send_invite_2", "send_invite_3"]
    assert tool_names.tool_name("get_current_time") == "custom_get_current_time"
    assert tool_names.tool_name("transfer_to_sales_team") == "custom_transfer_to_sales_team"


def test_a_very_long_name_is_cut_to_64_and_stays_unique():
    used: set[str] = set()
    a, b = tool_names.tool_name("x" * 200, used), tool_names.tool_name("x" * 200, used)
    assert len(a) == 64 and len(b) <= 64 and a != b and LLM_NAME.match(b)


def test_saved_names_are_normalised_and_an_empty_one_is_refused():
    assert tool_names.normalize_tool_name_for_save("Send WhatsApp Invite") == "send_whatsapp_invite"
    assert tool_names.normalize_tool_name_for_save("9 lives") == "tool_9_lives"
    assert tool_names.normalize_param_name_for_save("WhatsApp No") == "WhatsApp_No"       # case is kept
    for bad in ("", "   ", "!!!"):
        with pytest.raises(ValueError):
            tool_names.normalize_tool_name_for_save(bad)
        with pytest.raises(ValueError):
            tool_names.normalize_param_name_for_save(bad)


def test_parameters_are_sanitised_deduplicated_and_mapped_back():
    schema, originals = tool_names.sanitize_parameters([
        {"name": "WhatsApp No", "type": "text", "description": None, "required": True},
        {"name": "WhatsApp-No", "type": "number"},
        {"name": "", "type": "string"},
        {"name": "email", "type": "boolean", "description": "Where", "required": False},
    ])
    assert list(schema["properties"]) == ["WhatsApp_No", "WhatsApp_No_2", "email"]
    assert schema["properties"]["WhatsApp_No"] == {"type": "string", "description": ""}       # unknown type -> string
    assert schema["properties"]["WhatsApp_No_2"]["type"] == "number"
    assert schema["required"] == ["WhatsApp_No", "WhatsApp_No_2"]                              # only properties that exist
    assert originals == {"WhatsApp_No": "WhatsApp No", "WhatsApp_No_2": "WhatsApp-No", "email": "email"}
    assert all(re.match(r"^[A-Za-z0-9_]{1,64}$", n) for n in schema["properties"])


def test_no_parameters_gives_an_empty_object_schema():
    assert tool_names.sanitize_parameters(None) == ({"type": "object", "properties": {}, "required": []}, {})


# ---------- the live tool ----------

agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


def _row(name="Send WhatsApp Invite", parameters=None, http_method="POST", description="Sends the invite"):
    return SimpleNamespace(
        id=uuid.uuid4(), name=name, description=description, http_method=http_method, url="https://n8n.example/hook",
        headers=[], parameters=parameters if parameters is not None else [], timeout_ms=1000,
    )


class _Session:
    def say(self, *a, **k):
        pass


def _capture(monkeypatch, body="ok", status=200):
    captured, sent = {}, {}

    def fake_function_tool(fn, *, raw_schema):
        captured["fn"], captured["schema"] = fn, raw_schema
        return fn

    async def fake_webhook(**kwargs):
        sent.update(kwargs)

        def raise_for_status():
            if status >= 400:
                raise RuntimeError(f"HTTP {status}")

        return {"response": SimpleNamespace(raise_for_status=raise_for_status), "body": body, "status": status}

    monkeypatch.setattr(agent_session.agents.llm, "function_tool", fake_function_tool)
    monkeypatch.setattr(agent_session, "call_tool_webhook", fake_webhook)
    return captured, sent


async def test_the_model_sees_a_valid_name_and_schema_but_the_webhook_gets_the_users_own_parameter_names(monkeypatch):
    captured, sent = _capture(monkeypatch)
    row = _row(parameters=[{"name": "WhatsApp No", "type": "string", "description": "number", "required": True}])
    agent_session._make_webhook_tool(row, session=_Session(), message_before_tool_runs=None)
    assert LLM_NAME.match(captured["schema"]["name"]) and captured["schema"]["name"] == "send_whatsapp_invite"
    assert list(captured["schema"]["parameters"]["properties"]) == ["WhatsApp_No"]
    await captured["fn"]({"WhatsApp_No": "919876543210"})
    assert sent["arguments"] == {"WhatsApp No": "919876543210"}


async def test_an_empty_webhook_answer_never_reaches_the_model_as_an_empty_result(monkeypatch):
    captured, _ = _capture(monkeypatch, body="", status=200)
    agent_session._make_webhook_tool(_row(), session=_Session(), message_before_tool_runs=None)
    result = await captured["fn"]({})
    assert result and "returned no content" in result and "200" in result


async def test_a_failing_webhook_still_becomes_a_tool_error_the_model_can_explain(monkeypatch):
    captured, _ = _capture(monkeypatch, status=500)
    agent_session._make_webhook_tool(_row(), session=_Session(), message_before_tool_runs=None)
    with pytest.raises(agents.llm.ToolError):
        await captured["fn"]({})


async def test_a_missing_description_gets_a_default_instead_of_an_empty_one(monkeypatch):
    captured, _ = _capture(monkeypatch)
    agent_session._make_webhook_tool(_row(description=""), session=_Session(), message_before_tool_runs=None)
    assert captured["schema"]["description"]


def test_build_custom_tools_gives_every_attached_tool_a_unique_valid_name(monkeypatch, caplog):
    names = []

    def fake_function_tool(fn, *, raw_schema):
        names.append(raw_schema["name"])
        return fn

    monkeypatch.setattr(agent_session.agents.llm, "function_tool", fake_function_tool)
    rows = [_row("Send Invite"), _row("send invite"), _row("get_current_time")]
    agent_row = SimpleNamespace(id=uuid.uuid4(), tenant_id=uuid.uuid4(), tool_configs=[{"toolId": str(r.id), "enabled": True} for r in rows])

    class _Db:
        def scalars(self, _stmt):
            return SimpleNamespace(all=lambda: rows)

    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        agent_session.build_custom_tools(agent_row, _Db(), session=_Session())
    assert names == ["send_invite", "send_invite_2", "custom_get_current_time"]
    assert all(LLM_NAME.match(n) for n in names)
    assert "LIVEKIT_TOOLS_OFFERED_CUSTOM" in " ".join(r.getMessage() for r in caplog.records)


# ---------- session errors are visible and not silent ----------

class _LLMError:
    def __init__(self, recoverable, error="400 Bad Request: tools.0.name: string does not match pattern"):
        self.recoverable, self.error = recoverable, error


class _TTSError(_LLMError):
    pass


_LLMError.__name__ = "LLMError"
_TTSError.__name__ = "TTSError"


class _FakeSession:
    def __init__(self, say_raises=False):
        self.handlers, self.said, self._raises = {}, [], say_raises

    def on(self, event, cb=None):
        def deco(fn):
            self.handlers.setdefault(event, []).append(fn)
            return fn
        return deco(cb) if cb else deco

    def say(self, text, allow_interruptions=False):
        if self._raises:
            raise RuntimeError("session closing")
        self.said.append(text)


def _attach(**kw):
    session = _FakeSession(**kw)
    agent_session.attach_error_diagnostics(session, uuid.uuid4())
    return session, session.handlers["error"][0]


def test_an_unrecoverable_llm_error_is_logged_and_the_caller_hears_the_fallback(caplog):
    session, on_error = _attach()
    with caplog.at_level(logging.ERROR, logger="livekit_agent_session"):
        on_error(SimpleNamespace(error=_LLMError(recoverable=False), source=None))
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "LIVEKIT_SESSION_ERROR source=llm recoverable=False" in text and "does not match pattern" in text
    assert session.said == ["Sorry, I'm having trouble right now — could you say that again?"]


def test_the_fallback_is_spoken_at_most_once_per_cooldown(monkeypatch):
    clock = {"t": 1000.0}
    monkeypatch.setattr(agent_session.time, "monotonic", lambda: clock["t"])
    session, on_error = _attach()
    ev = SimpleNamespace(error=_LLMError(recoverable=False), source=None)
    on_error(ev)
    clock["t"] += 5
    on_error(ev)
    assert len(session.said) == 1
    clock["t"] += agent_session.ERROR_FALLBACK_COOLDOWN_S
    on_error(ev)
    assert len(session.said) == 2


def test_recoverable_and_non_llm_errors_are_logged_but_never_spoken(caplog):
    session, on_error = _attach()
    with caplog.at_level(logging.ERROR, logger="livekit_agent_session"):
        on_error(SimpleNamespace(error=_LLMError(recoverable=True, error="timeout"), source=None))
        on_error(SimpleNamespace(error=_TTSError(recoverable=False, error="tts down"), source=None))
    assert session.said == []
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "source=llm recoverable=True" in text and "source=tts recoverable=False" in text


def test_the_error_handler_never_raises(caplog):
    session, on_error = _attach(say_raises=True)
    on_error(SimpleNamespace(error=_LLMError(recoverable=False), source=None))     # say() fails: must not propagate
    on_error(SimpleNamespace())                                                    # a malformed event: must not propagate


# ---------- saving: the Tools API normalises names, reading old rows is untouched ----------

def _payload(**over):
    base = {"name": "Send WhatsApp Invite", "description": "d", "url": "https://n8n.example/hook",
            "parameters": [{"name": "WhatsApp No", "type": "string"}]}
    base.update(over)
    return base


def test_create_normalises_the_tool_and_parameter_names():
    tool = ToolCreate.model_validate(_payload())
    assert tool.name == "send_whatsapp_invite" and tool.parameters[0].name == "WhatsApp_No"


def test_create_refuses_an_unusable_name_and_two_parameters_that_collide():
    with pytest.raises(ValidationError):
        ToolCreate.model_validate(_payload(name="!!!"))
    with pytest.raises(ValidationError):
        ToolCreate.model_validate(_payload(parameters=[{"name": "a b"}, {"name": "a-b"}]))


def test_update_normalises_only_what_is_sent():
    assert ToolUpdate.model_validate({"description": "x"}).name is None
    update = ToolUpdate.model_validate({"name": "New Name", "parameters": [{"name": "My Param"}]})
    assert update.name == "new_name" and update.parameters[0].name == "My_Param"


def test_reading_an_old_tool_with_an_invalid_name_still_works():
    from datetime import datetime, timezone

    now = datetime.now(timezone.utc)
    old = ToolOut.model_validate({
        "id": uuid.uuid4(), "name": "Send WhatsApp Invite", "description": "", "http_method": "POST",
        "url": "https://x", "headers": [], "parameters": [{"name": "WhatsApp No"}], "timeout_ms": 1000,
        "created_at": now, "updated_at": now,
    })
    assert old.name == "Send WhatsApp Invite"      # shown as it was saved; the call-time sanitiser keeps it working
