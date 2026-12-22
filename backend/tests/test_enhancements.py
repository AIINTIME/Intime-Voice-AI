"""Enhancements (Advanced Settings tab): pause and resume, per agent behaviour switches, Barge-in Sensitivity, the Knowledge Base guard,
and the echo setting returned to the browser test panel. No real call is made; these are unit tests of the rules."""

from __future__ import annotations

import asyncio
import logging
import uuid
from types import SimpleNamespace

import pytest

from app.config import settings
from app.dynamics import flags, pause
from app.dynamics.config import load_config
from app.dynamics.controller import DynamicsController
from app.kbcache import keys
from app.livekit.interruption import effective_interruption

agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


class _Clock:
    t = 1000.0

    def __call__(self):
        return self.t


def _row(**o):
    base = dict(
        id="agent-1", tenant_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", primary_language="English", languages=[], stt_language=None,
        endpointing_timeout_ms=600, formality_level="medium", verbosity_level="medium", thinking_phrases_custom=[],
        interruption_recovery_enabled=False, acks_enabled=False, pause_resume_enabled=True,
    )
    base.update(o)
    return SimpleNamespace(**base)


@pytest.fixture
def dyn_on(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", True)
    for b in ("bargein", "acks", "pause"):
        monkeypatch.setattr(settings, f"dynamics_{b}_enabled", True)


def _controller(row=None) -> DynamicsController:
    return DynamicsController(row or _row(), clock=_Clock())


# ---- the phrase rule ----------------------------------------------------------------------------------------------------------
CFG = load_config()


@pytest.mark.parametrize(
    "text",
    ["wait", "Wait!", "okay, wait", "please hold on", "one minute please", "hold on a second", "ruko", "ruko ji", "ek minute", "एक मिनट", "रुको", "দাঁড়াও", "এক মিনিট"],
)
def test_pause_phrases_in_english_hindi_and_bengali(text):
    assert pause.classify(text, CFG) == pause.PAUSE


@pytest.mark.parametrize("text", ["go ahead", "okay go ahead", "continue please", "haan bolo", "chalo", "बोलिए", "বলুন"])
def test_resume_phrases(text):
    assert pause.classify(text, CFG) == pause.RESUME


@pytest.mark.parametrize(
    "text",
    ["Wait, what is the hostel fee?", "I will wait for the manager to call me back", "okay", "hmm", "stop calling me again", "what is the fee", ""],
)
def test_a_longer_sentence_or_a_plain_ack_is_not_a_pause(text):
    assert pause.classify(text, CFG) is None


def test_the_pause_lists_are_not_empty_and_the_hold_is_45_seconds():
    assert len(CFG.pause_phrases) > 20 and len(CFG.resume_phrases) > 20
    assert CFG.pause_hold_seconds == 45
    assert CFG.instruction_pause and CFG.instruction_resume


# ---- the controller -----------------------------------------------------------------------------------------------------------
def test_wait_then_go_ahead_then_a_normal_turn(dyn_on, caplog):
    c = _controller()
    with caplog.at_level(logging.INFO):
        d1 = c.on_user_turn_completed("wait")
        assert c.is_paused() is True
        assert d1.add_instruction == CFG.instruction_pause and d1.ack_text is None
        d2 = c.on_user_turn_completed("go ahead")
        assert c.is_paused() is False
        assert d2.add_instruction == CFG.instruction_resume
        d3 = c.on_user_turn_completed("what is the hostel fee")
    assert d3.add_instruction is None
    text = caplog.text
    assert "LIVEKIT_DYNAMICS_PAUSE" in text and "LIVEKIT_DYNAMICS_RESUME" in text
    assert "hostel" not in text  # no caller words in the log


def test_go_ahead_without_a_pause_is_an_ordinary_turn(dyn_on):
    c = _controller()
    d = c.on_user_turn_completed("go ahead")
    assert d.add_instruction is None and c.is_paused() is False


def test_a_real_sentence_clears_the_pause(dyn_on):
    c = _controller()
    c.on_user_turn_completed("wait")
    assert c.is_paused() is True
    c.on_user_turn_completed("actually I want to know the fee")
    assert c.is_paused() is False


def test_a_pause_turn_gets_no_recovery_line(dyn_on):
    c = _controller(_row(interruption_recovery_enabled=True))
    c.on_agent_interrupted(stop_ms=300)  # the "wait" talked over the agent
    d = c.on_user_turn_completed("wait")
    assert d.add_instruction == CFG.instruction_pause  # not the "answer first, then offer to continue" line


def test_pause_does_nothing_when_the_agent_switch_is_off(dyn_on):
    c = DynamicsController(_row(pause_resume_enabled=False, acks_enabled=True), clock=_Clock())
    d = c.on_user_turn_completed("wait")
    assert d.add_instruction is None and c.is_paused() is False


def test_pause_does_nothing_when_the_env_kill_switch_is_off(dyn_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_pause_enabled", False)
    c = _controller(_row(acks_enabled=True))
    assert c.on_user_turn_completed("wait").add_instruction is None


def test_the_hold_time_comes_from_the_config():
    c = DynamicsController(_row(), clock=_Clock())
    assert c.pause_hold_seconds() == 45.0


# ---- silence watchdog ---------------------------------------------------------------------------------------------------------
class _FakeSession:
    def __init__(self):
        self._handlers: dict[str, list] = {}
        self.said: list[str] = []

    def on(self, event, handler):
        self._handlers.setdefault(event, []).append(handler)

    def say(self, text, allow_interruptions=False):
        self.said.append(text)
        handle = type("Handle", (), {})()

        async def wait_for_playout():
            return None

        handle.wait_for_playout = wait_for_playout
        return handle


class _FakeRoom:
    async def disconnect(self):
        pass


async def _run_watchdog(is_paused, seconds, hold=30.0, until_said=False):
    """Runs the watchdog. until_said: stop as soon as it has spoken (or after `seconds`), so a slow machine cannot reach the hang-up."""
    session = _FakeSession()
    task = asyncio.create_task(
        agent_session.watch_caller_silence(session, _FakeRoom(), "call-1", 1.0, is_paused=is_paused, pause_hold_s=hold)
    )
    waited = 0.0
    while waited < seconds and not (until_said and session.said):
        await asyncio.sleep(0.1)
        waited += 0.1
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    return session.said


async def test_the_silence_prompt_is_held_while_the_call_is_paused():
    assert await _run_watchdog(lambda: True, 3.5) == []


async def test_the_silence_prompt_still_fires_when_not_paused():
    assert await _run_watchdog(lambda: False, 6.0, until_said=True) == ["Hello, are you still there?"]  # polls every second: first prompt at about 2 s, the hang-up at about 4 s


async def test_a_broken_pause_check_falls_back_to_the_normal_timeout():
    def boom():
        raise RuntimeError("x")

    assert await _run_watchdog(boom, 6.0, until_said=True) == ["Hello, are you still there?"]


async def test_the_pause_hold_ends_after_the_hold_time():
    assert await _run_watchdog(lambda: True, 8.0, hold=2.0, until_said=True) == ["Hello, are you still there?"]


def test_the_worker_passes_the_pause_check_only_when_the_controller_exists(dyn_on):
    from app.livekit.worker import _pause_hold_args

    assert _pause_hold_args(SimpleNamespace(dynamics=None)) == {}
    ctl = _controller()
    args = _pause_hold_args(SimpleNamespace(dynamics=ctl))
    assert args["is_paused"] == ctl.is_paused and args["pause_hold_s"] == 45.0


# ---- Barge-in Sensitivity -----------------------------------------------------------------------------------------------------
def _irow(sens, dur=1.0, words=3):
    return SimpleNamespace(barge_in_sensitivity=sens, interruption_min_duration_sec=dur, interruption_min_words=words)


def test_sensitivity_50_or_missing_changes_nothing():
    assert effective_interruption(_irow(50)) == (1.0, 3)
    assert effective_interruption(_irow(None)) == (1.0, 3)
    assert effective_interruption(_irow("x")) == (1.0, 3)


@pytest.mark.parametrize("sens,expected", [(0, (1.5, 5)), (25, (1.25, 4)), (75, (0.75, 2)), (100, (0.5, 1))])
def test_sensitivity_moves_both_numbers(sens, expected):
    assert effective_interruption(_irow(sens)) == expected


def test_a_higher_slider_never_makes_the_agent_harder_to_stop():
    last = None
    for s in range(0, 101, 5):
        d, w = effective_interruption(_irow(s))
        if last:
            assert d <= last[0] and w <= last[1]
        last = (d, w)


def test_limits_and_the_no_word_gate():
    assert effective_interruption(_irow(100, dur=0.25, words=1)) == (0.2, 1)
    assert effective_interruption(_irow(0, dur=4.0, words=9)) == (5.0, 10)
    assert effective_interruption(_irow(100, dur=0.0, words=0)) == (0.0, 0)
    assert effective_interruption(_irow(999)) == effective_interruption(_irow(100))


# ---- Knowledge Base guard -----------------------------------------------------------------------------------------------------
COLL = uuid.uuid4()


def _fake_search(monkeypatch, scores):
    results = [{"text": f"chunk {i}", "score": s} for i, s in enumerate(scores)]
    monkeypatch.setattr(agent_session.kb_retrieval, "search_collection", lambda *a, **k: list(results))


def test_min_score_zero_keeps_everything(monkeypatch):
    _fake_search(monkeypatch, [0.9, 0.2])
    assert len(agent_session._kb_search_results("q", 5, (COLL,), None)) == 2


def test_min_score_drops_weak_chunks_and_logs_numbers_only(monkeypatch, caplog):
    _fake_search(monkeypatch, [0.9, 0.5, 0.2])
    with caplog.at_level(logging.INFO):
        kept = agent_session._kb_search_results("secret question text", 5, (COLL,), None, 0.5)
    assert [r["text"] for r in kept] == ["chunk 0", "chunk 1"]
    assert "LIVEKIT_KB_MIN_SCORE dropped=1 kept=2" in caplog.text
    assert "secret question" not in caplog.text


def test_everything_below_the_floor_means_no_chunks(monkeypatch):
    _fake_search(monkeypatch, [0.3, 0.1])
    assert agent_session._kb_search_results("q", 5, (COLL,), None, 0.8) == []


def test_kb_min_score_reads_the_agent_row_safely():
    assert agent_session._kb_min_score(SimpleNamespace(kb_min_score=0.4)) == 0.4
    assert agent_session._kb_min_score(SimpleNamespace(kb_min_score=None)) == 0.0
    assert agent_session._kb_min_score(SimpleNamespace(kb_min_score="bad")) == 0.0
    assert agent_session._kb_min_score(SimpleNamespace(kb_min_score=-3)) == 0.0
    assert agent_session._kb_min_score(SimpleNamespace()) == 0.0


def _digest(**over):
    base = dict(
        tenant_id=uuid.uuid4(), collection_ids=[COLL], revisions={str(COLL): 1}, top_k=5, query_norm="fee", mode="managed", agent_id=None,
    )
    base.update(over)
    return keys.digest(**base)


def test_the_cache_key_changes_with_the_score_floor_and_stays_as_before_when_off():
    t = uuid.uuid4()
    assert _digest(tenant_id=t, variant="") == _digest(tenant_id=t)
    assert _digest(tenant_id=t, variant="min0.5") != _digest(tenant_id=t)
    assert _digest(tenant_id=t, variant="min0.5") != _digest(tenant_id=t, variant="min0.7")


def _kb_agent(**o):
    row = SimpleNamespace(id=uuid.uuid4(), name="a", thinking_phrases_enabled=False, kb_no_match_rule_enabled=False, kb_min_score=0.0)
    for k, v in o.items():
        setattr(row, k, v)
    return agent_session.OmniBoundAgent(instructions="x", agent_row=row, kb_collection_ids=[COLL])


class _Ctx:
    def __init__(self):
        self.added = []

    def add_message(self, *, role, content):
        self.added.append((role, content))


def _msg(text):
    return SimpleNamespace(text_content=text)


async def test_no_match_rule_off_adds_nothing(monkeypatch):
    agent = _kb_agent()

    async def empty(q):
        return ()

    agent._search_kb = empty
    ctx = _Ctx()
    assert await agent._ground_turn(ctx, _msg("what is the hostel fee for next year")) is True
    assert ctx.added == []


async def test_no_match_rule_on_adds_the_do_not_guess_line(caplog):
    agent = _kb_agent(kb_no_match_rule_enabled=True)

    async def empty(q):
        return ()

    agent._search_kb = empty
    ctx = _Ctx()
    with caplog.at_level(logging.INFO):
        assert await agent._ground_turn(ctx, _msg("what is the hostel fee for next year")) is True
    assert len(ctx.added) == 1 and ctx.added[0][0] == "system" and "Do not guess" in ctx.added[0][1]
    assert "LIVEKIT_KB_NO_MATCH_RULE" in caplog.text and "hostel" not in caplog.text


async def test_no_match_rule_is_not_used_when_chunks_were_found():
    agent = _kb_agent(kb_no_match_rule_enabled=True)

    async def found(q):
        return ("The fee is 5000.",)

    agent._search_kb = found
    ctx = _Ctx()
    assert await agent._ground_turn(ctx, _msg("what is the hostel fee for next year")) is False
    assert len(ctx.added) == 1 and "Relevant knowledge base context" in ctx.added[0][1]


async def test_no_match_rule_is_not_used_on_a_timeout():
    agent = _kb_agent(kb_no_match_rule_enabled=True)

    async def slow(q):
        raise asyncio.TimeoutError

    agent._search_kb = slow
    ctx = _Ctx()
    assert await agent._ground_turn(ctx, _msg("what is the hostel fee for next year")) is False
    assert ctx.added == []


# ---- columns, schema, tabs, echo ----------------------------------------------------------------------------------------------
NEW_COLUMNS = ("pause_resume_enabled", "acks_enabled", "interruption_recovery_enabled", "kb_min_score", "kb_no_match_rule_enabled")


def test_the_new_columns_exist_with_safe_defaults():
    from app.models.agent import Agent

    for name in NEW_COLUMNS:
        col = Agent.__table__.c[name]
        assert col.nullable is False
        assert str(col.server_default.arg) in ("false", "0")


def test_the_new_options_belong_to_the_advanced_settings_tab():
    from app.models import agent_tabs

    for name in NEW_COLUMNS:
        assert name in agent_tabs.TAB_FIELDS[agent_tabs.TAB_ADVANCED]
        assert agent_tabs.TAB_OF_FIELD[name] == agent_tabs.TAB_ADVANCED


def test_schema_defaults_and_the_score_range():
    from pydantic import ValidationError

    from app.schemas.agent import AgentUpdate

    u = AgentUpdate(kb_min_score=0.4, pause_resume_enabled=True)
    assert u.kb_min_score == 0.4 and u.pause_resume_enabled is True
    with pytest.raises(ValidationError):
        AgentUpdate(kb_min_score=-1)
    with pytest.raises(ValidationError):
        AgentUpdate(kb_min_score=11)


def test_the_test_call_token_carries_the_echo_setting():
    from app.schemas.agent_version import TestCallTokenResponse

    assert TestCallTokenResponse(url="u", token="t", room_name="r").model_dump(by_alias=True)["echoCancellation"] is None
    assert TestCallTokenResponse(url="u", token="t", room_name="r", echo_cancellation=False).model_dump(by_alias=True)["echoCancellation"] is False


def test_the_env_defaults_for_pause():
    assert settings.dynamics_pause_enabled is True
    assert flags.behaviour_enabled("pause", _row()) is True
