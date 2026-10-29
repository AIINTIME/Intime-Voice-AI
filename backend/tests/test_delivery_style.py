"""Tests for Agent.formality_level/assertiveness_level/verbosity_level (TRK-008/CMP-008,
"Configurable delivery") actually reaching the system prompt sent to the LLM.

No LLM or TTS provider wired in provider_mapping.py exposes a real "formality"/"assertiveness"/
"verbosity" API parameter (confirmed by that file's own inspect.signature audit) — these fields
only ever work by deterministically expanding into a fixed coaching sentence appended to the
prompt via app/livekit/agent_session.py::_apply_delivery_style, which is what's under test here.

Requires the real `livekit-agents` package (agent_session.py imports it at module level) —
skipped automatically if unavailable, matching this project's other livekit-dependent tests
(see test_stt_fallback_mode.py).
"""

from types import SimpleNamespace

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")


def _agent(**overrides):
    defaults = {"formality_level": "medium", "assertiveness_level": "medium", "verbosity_level": "medium"}
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def test_all_medium_leaves_prompt_unchanged():
    base = "You are Appu, a cab-booking assistant."
    result = agent_session._apply_delivery_style(base, _agent())
    assert result == base


def test_high_formality_appends_formal_instruction():
    base = "You are Appu."
    result = agent_session._apply_delivery_style(base, _agent(formality_level="high"))
    assert result.startswith(base)
    assert "Delivery style (follow these instructions):" in result
    assert "formally" in result.lower()
    assert "Sir/Madam" in result


def test_low_assertiveness_appends_gentle_instruction():
    result = agent_session._apply_delivery_style("Base prompt.", _agent(assertiveness_level="low"))
    assert "gentle" in result.lower()


def test_high_verbosity_appends_elaborate_instruction():
    result = agent_session._apply_delivery_style("Base prompt.", _agent(verbosity_level="high"))
    assert "elaborate" in result.lower()


def test_multiple_non_medium_levels_all_appear_together():
    result = agent_session._apply_delivery_style(
        "Base prompt.",
        _agent(formality_level="high", assertiveness_level="high", verbosity_level="low"),
    )
    assert "formally" in result.lower()
    assert "firm" in result.lower()
    assert "one short sentence" in result.lower()


def test_missing_level_falls_back_to_medium_behavior():
    # A pre-migration/default-less agent row (or a mock missing the attribute) must not raise and
    # must behave exactly like an explicit "medium" — no sentence appended.
    base = "Base prompt."
    agent = SimpleNamespace()
    result = agent_session._apply_delivery_style(base, agent)
    assert result == base
