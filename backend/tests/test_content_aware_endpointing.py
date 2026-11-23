"""Tests for the platform-wide latency fix's content-aware endpointing patience
(app/livekit/agent_session.py::_is_dictation_prone_prompt / _apply_content_aware_endpointing).

Real production Call.session_events showed agents paying 1-3+ seconds of avoidable silence-wait
on every single turn because of the old wait_for_more_input blanket toggle, which forced the
whole call into a patient profile just to protect the rare turns where a caller dictates a phone
number/address with pauses. This replaces that blanket toggle with a per-turn decision based on
what the agent itself just asked.

Requires the real `livekit-agents` package (agent_session.py imports it at module level) —
skipped automatically if unavailable, matching this project's other livekit-dependent tests
(see test_stt_fallback_mode.py).
"""

from types import SimpleNamespace

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")
agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")


DICTATION_PRONE_PROMPTS = [
    "What's your phone number?",
    "Could you give me your mobile number?",
    "Can I get your email address?",
    "What's your pin code?",
    "Please share your home address.",
    "What's your date of birth?",
    "Could you spell your name for me?",
    "What's your Aadhaar number?",
    "Can you read out your order number?",
]

ORDINARY_PROMPTS = [
    "Would you like home delivery?",
    "Is that correct?",
    "Can I help you with anything else?",
    "Great, thank you!",
    "Do you want to proceed with the booking?",
]


@pytest.mark.parametrize("text", DICTATION_PRONE_PROMPTS)
def test_dictation_prone_prompts_detected(text):
    assert agent_session._is_dictation_prone_prompt(text) is True


@pytest.mark.parametrize("text", ORDINARY_PROMPTS)
def test_ordinary_prompts_not_flagged(text):
    assert agent_session._is_dictation_prone_prompt(text) is False


def test_empty_or_none_text_is_not_dictation_prone():
    assert agent_session._is_dictation_prone_prompt("") is False
    assert agent_session._is_dictation_prone_prompt(None) is False


class _FakeAgent:
    def __init__(self):
        self._turn_handling: dict = {}


class _FakeSession:
    def __init__(self):
        self.current_agent = _FakeAgent()


def test_dictation_prone_text_arms_patient_profile():
    session = _FakeSession()
    agent_session._apply_content_aware_endpointing(session, "What's your phone number?")
    assert session.current_agent._turn_handling["endpointing"] == agent_session._PATIENT_ENDPOINTING


def test_ordinary_text_arms_fast_profile():
    session = _FakeSession()
    agent_session._apply_content_aware_endpointing(session, "Is that correct?")
    assert session.current_agent._turn_handling["endpointing"] == agent_session._FAST_ENDPOINTING


def test_profile_resets_on_next_turn_no_persistent_drift():
    """A patient turn must not leak into the turn after it — each assistant utterance
    re-decides the profile independently."""
    session = _FakeSession()
    agent_session._apply_content_aware_endpointing(session, "What's your phone number?")
    assert session.current_agent._turn_handling["endpointing"] == agent_session._PATIENT_ENDPOINTING
    agent_session._apply_content_aware_endpointing(session, "Great, thanks! Anything else?")
    assert session.current_agent._turn_handling["endpointing"] == agent_session._FAST_ENDPOINTING


def test_patient_profile_max_delay_well_below_old_blanket_ceiling():
    # The old wait_for_more_input blanket forced max_delay up to 3.0s for the whole call; the new
    # per-turn patient profile must stay meaningfully tighter than that.
    assert agent_session._PATIENT_ENDPOINTING["max_delay"] < 3.0


def test_resolve_endpointing_no_longer_reads_wait_for_more_input():
    # wait_for_more_input=True must have zero effect now — only endpointing_mode/timeout/min/max
    # drive the session-level baseline (per-turn patience is handled separately).
    base_kwargs = dict(
        endpointing_mode="fixed",
        endpointing_timeout_ms=400,
        endpointing_min_ms=400,
        endpointing_max_ms=1200,
    )
    agent_true = SimpleNamespace(wait_for_more_input=True, **base_kwargs)
    agent_false = SimpleNamespace(wait_for_more_input=False, **base_kwargs)
    assert agent_session._resolve_endpointing(agent_true) == agent_session._resolve_endpointing(agent_false)
    assert agent_session._resolve_endpointing(agent_false) == {"mode": "fixed", "min_delay": 0.4}
