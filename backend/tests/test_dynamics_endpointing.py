"""H17 S1: endpointing adaptation (written before the code)."""

from __future__ import annotations

import random

import pytest

from app.dynamics import config as dyn_config
from app.dynamics.config import get_config
from app.dynamics.endpointing import CUTOFF, LONG_WAIT, EndpointAdapter, detect_cutoff, detect_long_wait
from app.dynamics.state import CallerState


def _state(ms=600):
    return CallerState(endpoint_ms=ms)


def test_starting_value_comes_from_the_tier_config_not_a_constant():
    cfg = get_config()
    assert [cfg.start_endpoint_ms(t, None) for t in ("economy", "standard", "premium")] == [600, 550, 500]


def test_unknown_tier_falls_back_to_the_agents_own_setting():
    cfg = get_config()
    assert cfg.start_endpoint_ms("nonsense", 420) == 420
    assert cfg.start_endpoint_ms(None, 420) == 420


def test_fallback_is_clamped_into_the_bounds():
    cfg = get_config()
    assert cfg.start_endpoint_ms(None, 5000) == 900 and cfg.start_endpoint_ms(None, 10) == 300


def test_no_tier_and_no_fallback_uses_the_default_tier_value():
    assert get_config().start_endpoint_ms(None, None) == get_config().start_endpoint_ms(get_config().default_tier, None)


def test_s1_cutoff_adds_100_and_long_wait_subtracts_50():
    ad = EndpointAdapter(get_config())
    st = _state(600)
    assert ad.on_event(st, CUTOFF) == 700 and st.endpoint_ms == 700 and st.cutoff_count == 1
    assert ad.on_event(st, LONG_WAIT) == 650 and st.endpoint_ms == 650 and st.long_wait_count == 1


def test_cap_at_900_and_floor_at_300():
    ad = EndpointAdapter(get_config())
    st = _state(850)
    ad.on_event(st, CUTOFF)
    ad.on_event(st, CUTOFF)
    assert st.endpoint_ms == 900
    st = _state(320)
    ad.on_event(st, LONG_WAIT)
    ad.on_event(st, LONG_WAIT)
    assert st.endpoint_ms == 300


def test_unknown_event_changes_nothing():
    ad = EndpointAdapter(get_config())
    st = _state(600)
    assert ad.on_event(st, "bogus") == 600 and st.endpoint_ms == 600


def test_state_is_per_caller_not_shared():
    ad = EndpointAdapter(get_config())
    priya, other = _state(600), _state(600)
    ad.on_event(priya, CUTOFF)
    assert priya.endpoint_ms == 700 and other.endpoint_ms == 600


def test_any_sequence_of_10000_events_stays_between_300_and_900():
    ad = EndpointAdapter(get_config())
    rng = random.Random(1234)
    st = _state(600)
    for _ in range(10_000):
        ad.on_event(st, rng.choice([CUTOFF, LONG_WAIT, "other"]))
        assert 300 <= st.endpoint_ms <= 900


def test_out_of_range_starting_state_is_clamped_on_the_next_event():
    ad = EndpointAdapter(get_config())
    st = _state(5000)
    assert ad.on_event(st, CUTOFF) == 900
    st = _state(-50)
    assert ad.on_event(st, LONG_WAIT) == 300


# ---- how a cut-off and a long wait are detected ---------------------------------------------------------------------------
def test_caller_resuming_right_after_the_agent_started_is_a_cutoff():
    # Priya paused 0.7 s, the agent started at t=10.0, she resumed at t=10.4 and the agent had played 0.4 s
    assert detect_cutoff(agent_audio_started_at=10.0, user_resumed_at=10.4, agent_played_s=0.4) is True


def test_resuming_after_a_long_time_is_a_normal_barge_in_not_a_cutoff():
    assert detect_cutoff(agent_audio_started_at=10.0, user_resumed_at=11.5, agent_played_s=1.5) is False


def test_resuming_within_the_window_but_after_much_agent_audio_is_not_a_cutoff():
    assert detect_cutoff(agent_audio_started_at=10.0, user_resumed_at=10.9, agent_played_s=1.6) is False


def test_user_speech_before_the_agent_started_is_not_a_cutoff():
    assert detect_cutoff(agent_audio_started_at=10.0, user_resumed_at=9.9, agent_played_s=0.0) is False


def test_waiting_more_than_1200ms_is_a_long_wait():
    assert detect_long_wait(user_ended_at=5.0, agent_first_audio_at=6.3) is True
    assert detect_long_wait(user_ended_at=5.0, agent_first_audio_at=6.2) is False
    assert detect_long_wait(user_ended_at=5.0, agent_first_audio_at=5.5) is False


def test_thresholds_come_from_config(monkeypatch):
    cfg = get_config()
    assert cfg.cutoff_resume_within_ms == 1000 and cfg.cutoff_agent_played_max_ms == 1500 and cfg.long_wait_ms == 1200
    assert cfg.endpoint_min_ms == 300 and cfg.endpoint_max_ms == 900
    assert cfg.cutoff_add_ms == 100 and cfg.long_wait_sub_ms == 50


def test_config_module_exposes_a_cached_loader():
    assert dyn_config.get_config() is dyn_config.get_config()
