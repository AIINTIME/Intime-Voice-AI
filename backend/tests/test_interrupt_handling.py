"""Smart interruption (H17): the interrupt-phrase rule, the silence watchdog, the Enhancements columns that were dropped, and the
test-call words log. No real call is made; these are unit tests of the rules."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.config import settings
from app.dynamics.config import load_config
from app.dynamics.interrupt import is_interrupt_phrase

agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")

CFG = load_config()


# ---- the phrase rule ----------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "text",
    [
        "wait", "Wait!", "Wait, wait, wait.", "wait wait", "okay, wait", "please listen", "listen", "excuse me", "sorry", "hold on",
        "please hold on", "ruko", "ruko ruko", "suniye", "सुनो", "रुको रुको", "দাঁড়ান", "শুনুন",
    ],
)
def test_interrupt_phrases_in_english_hindi_and_bengali(text):
    assert is_interrupt_phrase(text, CFG) is True


@pytest.mark.parametrize(
    "text",
    [
        "", "   ", "hmm", "okay", "haan ji", "Wait, what is the hostel fee?", "No no no, so just can it be no any other",
        "sorry I did not get the fee", "can you listen to my question about parking",
    ],
)
def test_real_sentences_and_listening_words_are_not_interrupt_phrases(text):
    assert is_interrupt_phrase(text, CFG) is False


def test_garbage_input_never_raises():
    assert is_interrupt_phrase(None, CFG) is False  # type: ignore[arg-type]
    assert is_interrupt_phrase("???", CFG) is False


def test_every_language_has_at_least_one_line_and_no_line_is_empty():
    for language in ("english", "hindi", "bengali"):
        lines = CFG.interrupt_lines[language]
        assert lines and all(isinstance(x, str) and x.strip() for x in lines)


def test_the_carry_on_instruction_exists():
    assert "carry on" in CFG.instruction_resume_after_ack.lower()


# ---- silence watchdog (no pause hold any more) -------------------------------------------------------------------------------
class _FakeSession:
    def __init__(self):
        self.said: list[str] = []

    def on(self, event, handler):
        pass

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


async def test_the_silence_prompt_fires_after_the_timeout():
    session = _FakeSession()
    task = asyncio.create_task(agent_session.watch_caller_silence(session, _FakeRoom(), "call-1", 1.0))
    waited = 0.0
    while waited < 6.0 and not session.said:  # polls every second: the first prompt comes at about 2 s, the hang-up at about 4 s
        await asyncio.sleep(0.1)
        waited += 0.1
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert session.said == ["Hello, are you still there?"]


def test_the_watchdog_no_longer_takes_pause_arguments():
    import inspect

    params = inspect.signature(agent_session.watch_caller_silence).parameters
    assert "is_paused" not in params and "pause_hold_s" not in params


# ---- the dropped columns ------------------------------------------------------------------------------------------------------
DROPPED = ("kb_min_score", "kb_no_match_rule_enabled", "interruption_recovery_enabled", "acks_enabled", "pause_resume_enabled")


def test_the_dropped_columns_are_gone_from_the_model_and_the_schemas():
    from app.models.agent import Agent
    from app.schemas.agent import AgentBase, AgentUpdate

    for name in DROPPED:
        assert not hasattr(Agent, name)
        assert name not in AgentBase.model_fields and name not in AgentUpdate.model_fields


def test_the_migration_drops_exactly_those_columns_after_the_enhancements_one():
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    scripts = ScriptDirectory.from_config(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")))
    rev = scripts.get_revision("t8b2d0f6a579")
    assert rev.down_revision == "s7a1c9e5d468"
    source = Path(rev.path).read_text(encoding="utf-8")
    for name in DROPPED:
        assert f'"{name}"' in source


def test_an_old_published_snapshot_with_the_dropped_keys_still_applies():
    from app.services.agent_versions import _apply_snapshot

    agent = SimpleNamespace(name="old", adaptive_interruption=False)
    _apply_snapshot(agent, {"name": "new", "adaptive_interruption": True, **{k: True for k in DROPPED}})
    assert agent.name == "new" and agent.adaptive_interruption is True
    assert not any(hasattr(agent, k) for k in DROPPED)


# ---- env defaults ---------------------------------------------------------------------------------------------------------------
def test_env_defaults():
    assert settings.interrupt_min_duration_s == 0.5
    assert settings.log_test_call_words is False
    assert settings.dynamics_acks_enabled is False


# ---- the test-call words log -----------------------------------------------------------------------------------------------------
class _DiagSession:
    def __init__(self):
        self.handlers = {}

    def on(self, event):
        def deco(fn):
            self.handlers[event] = fn
            return fn

        return deco


def _heard(session, text, is_final=True):
    session.handlers["user_input_transcribed"](SimpleNamespace(transcript=text, is_final=is_final))


def test_heard_words_are_logged_only_when_asked_to(caplog):
    import uuid

    caplog.set_level(logging.INFO)
    off = _DiagSession()
    agent_session.attach_call_diagnostics(off, uuid.uuid4())
    if "user_input_transcribed" in off.handlers:
        _heard(off, "secret words")
    assert "LIVEKIT_HEARD_TEST" not in caplog.text

    on = _DiagSession()
    agent_session.attach_call_diagnostics(on, uuid.uuid4(), log_heard_words=True)
    _heard(on, "interim words", is_final=False)
    assert "LIVEKIT_HEARD_TEST" not in caplog.text  # only the final transcript
    _heard(on, "hello there")
    assert "LIVEKIT_HEARD_TEST 'hello there'" in caplog.text
