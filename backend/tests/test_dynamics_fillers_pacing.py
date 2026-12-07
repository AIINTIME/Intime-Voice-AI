"""H17 S4 and pacing (written before the code)."""

from __future__ import annotations

import random

import pytest

from app.dynamics.config import get_config
from app.dynamics.fillers import FillerPolicy
from app.dynamics.pacing import PacingPolicy, clamp_rate
from app.dynamics.state import CallerState
from app.livekit import thinking_phrases


def _state(**o):
    s = CallerState(endpoint_ms=600, language="hindi")
    for k, v in o.items():
        setattr(s, k, v)
    return s


# ---- S4: fillers ------------------------------------------------------------------------------------------------------
def test_s4_running_span_over_700ms_plays_a_filler_in_the_callers_language():
    phrase = FillerPolicy(get_config()).should_fill(True, 1200, "hindi")
    assert phrase
    all_hindi = {p for tiers in thinking_phrases.BANK["hindi"].values() for tier in tiers for p in tier}
    assert phrase in all_hindi


def test_s4_no_span_means_no_filler():
    assert FillerPolicy(get_config()).should_fill(False, 1200, "hindi") is None


def test_expected_500ms_is_too_short():
    assert FillerPolicy(get_config()).should_fill(True, 500, "hindi") is None


def test_exactly_700ms_is_not_enough_701_is():
    p = FillerPolicy(get_config())
    assert p.should_fill(True, 700, "hindi") is None
    assert p.should_fill(True, 701, "hindi") is not None


def test_filler_follows_the_callers_language():
    p = FillerPolicy(get_config())
    bengali = {x for tiers in thinking_phrases.BANK["bengali"].values() for tier in tiers for x in tier}
    english = {x for tiers in thinking_phrases.BANK["english"].values() for tier in tiers for x in tier}
    assert p.should_fill(True, 1200, "bengali") in bengali
    assert p.should_fill(True, 1200, "english") in english


def test_unknown_or_missing_language_gives_no_filler_never_a_wrong_one():
    p = FillerPolicy(get_config())
    assert p.should_fill(True, 1200, "klingon") is None and p.should_fill(True, 1200, None) is None


@pytest.mark.parametrize("kind", ["compliance", "price", "confirmation"])
def test_no_filler_in_compliance_price_or_confirmation_lines(kind):
    assert FillerPolicy(get_config()).should_fill(True, 1200, "hindi", line_kind=kind) is None


def test_unknown_expected_duration_means_no_filler():
    assert FillerPolicy(get_config()).should_fill(True, None, "hindi") is None
    assert FillerPolicy(get_config()).should_fill(True, -5, "hindi") is None


def test_the_counter_rotates_phrases():
    p = FillerPolicy(get_config())
    seen = {p.should_fill(True, 1200, "english", counter=i) for i in range(6)}
    assert len(seen) >= 2


# ---- pacing -----------------------------------------------------------------------------------------------------------
def test_default_rate_is_normal_speed():
    assert PacingPolicy(get_config()).rate(_state()) == 1.0


def test_two_repeat_requests_slow_the_agent_to_0_9():
    assert PacingPolicy(get_config()).rate(_state(repeat_count=1)) == 1.0
    assert PacingPolicy(get_config()).rate(_state(repeat_count=2)) == 0.9
    assert PacingPolicy(get_config()).rate(_state(repeat_count=9)) == 0.9


def test_fast_caller_gets_1_05():
    assert PacingPolicy(get_config()).rate(_state(speech_rate_wps=4.2)) == 1.05


def test_slowing_wins_over_speeding_up():
    assert PacingPolicy(get_config()).rate(_state(repeat_count=2, speech_rate_wps=5.0)) == 0.9


def test_a_normal_speed_caller_gets_normal_speed():
    assert PacingPolicy(get_config()).rate(_state(speech_rate_wps=2.5)) == 1.0


def test_rate_never_leaves_0_9_to_1_1_for_any_state():
    p = PacingPolicy(get_config())
    rng = random.Random(5)
    for _ in range(2000):
        st = _state(
            repeat_count=rng.randint(-5, 50),
            speech_rate_wps=rng.choice([None, rng.uniform(-10, 50)]),
        )
        assert 0.9 <= p.rate(st) <= 1.1


@pytest.mark.parametrize("raw,expected", [(0.1, 0.9), (5.0, 1.1), (1.0, 1.0), (float("nan"), 1.0), (float("inf"), 1.1), (float("-inf"), 0.9)])
def test_clamp_rate(raw, expected):
    assert clamp_rate(raw, get_config()) == expected


def test_a_misconfigured_rate_is_still_clamped(monkeypatch):
    cfg = get_config()
    monkeypatch.setattr(cfg, "pacing_fast", 3.0)
    monkeypatch.setattr(cfg, "pacing_slow", 0.1)
    p = PacingPolicy(cfg)
    assert p.rate(_state(speech_rate_wps=9.0)) == 1.1
    assert p.rate(_state(repeat_count=3)) == 0.9


# ---- repeat requests and speech rate -----------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "text",
    ["can you repeat that", "Sorry, say that again?", "pardon", "phir se bolo", "dobara boliye", "kya kaha", "फिर से बोलिए", "ki bollen abar", "আবার বলুন", "আরেকবার বলেন"],
)
def test_repeat_requests_are_detected_in_english_hindi_bengali(text):
    assert PacingPolicy(get_config()).is_repeat_request(text) is True


@pytest.mark.parametrize("text", ["parking hai kya", "I want a 3 BHK", "আমার বাজেট কম", "haan theek hai"])
def test_ordinary_speech_is_not_a_repeat_request(text):
    assert PacingPolicy(get_config()).is_repeat_request(text) is False


def test_observe_turn_counts_repeats_and_tracks_speech_rate():
    p = PacingPolicy(get_config())
    st = _state()
    p.observe_turn(st, "phir se bolo", words=3, seconds=1.0)
    p.observe_turn(st, "can you repeat that", words=4, seconds=1.0)
    assert st.repeat_count == 2
    assert st.speech_rate_wps is not None and st.speech_rate_wps > 0


def test_observe_turn_ignores_bad_timing():
    p = PacingPolicy(get_config())
    st = _state()
    p.observe_turn(st, "hello there", words=2, seconds=0)
    p.observe_turn(st, "hello there", words=0, seconds=2)
    p.observe_turn(st, "hello there", words=2, seconds=-1)
    assert st.speech_rate_wps is None


def test_short_turns_do_not_set_the_speech_rate():
    p = PacingPolicy(get_config())
    st = _state()
    p.observe_turn(st, "haan", words=1, seconds=0.2)
    assert st.speech_rate_wps is None
