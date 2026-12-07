"""H17 S5: barge-in, history truncation, backchannel filter, stop-time measurement (written before the code)."""

from __future__ import annotations

import random

import pytest

from app.dynamics.bargein import StopTimer, is_backchannel, truncate_to_played

REPLY = "The 3 BHK starts from sixty five lakh rupees, and the possession is in..."


# ---- truncate_to_played ----------------------------------------------------------------------------------------------
def test_full_reply_keeps_its_last_word():
    assert truncate_to_played(REPLY, len(REPLY)) == REPLY
    assert truncate_to_played(REPLY, len(REPLY) + 50) == REPLY


def test_cut_on_a_word_boundary_keeps_the_last_heard_word():
    cut = REPLY.index(" and the")  # "...rupees," fully played, the space not yet
    assert truncate_to_played(REPLY, cut) == "The 3 BHK starts from sixty five lakh rupees,"
    after_space = cut + 1  # the space itself played
    assert truncate_to_played(REPLY, after_space) == "The 3 BHK starts from sixty five lakh rupees,"


def test_word_followed_by_punctuation_counts_as_complete():
    cut = REPLY.index("in...") + len("in")
    assert truncate_to_played(REPLY, cut) == "The 3 BHK starts from sixty five lakh rupees, and the possession is in"


def test_cut_inside_a_word_drops_only_that_word():
    cut = REPLY.index("possession") + 4  # "poss"
    assert truncate_to_played(REPLY, cut) == "The 3 BHK starts from sixty five lakh rupees, and the"


def test_cut_inside_the_first_word_gives_empty():
    assert truncate_to_played("Possession is soon", 3) == ""


def test_nothing_played_gives_empty():
    assert truncate_to_played(REPLY, 0) == "" and truncate_to_played(REPLY, -5) == ""


def test_cut_before_a_hindi_vowel_sign_is_inside_the_word():
    text = "आपका बजट क्या है"
    cut = text.index("बजट") + 1  # after "ब", before "ज"
    assert truncate_to_played(text, cut) == "आपका"
    full_word = text.index("बजट") + len("बजट")
    assert truncate_to_played(text, full_word) == "आपका बजट"


def test_cut_inside_a_bengali_word_drops_it():
    text = "আপনার বাজেট কত"
    cut = text.index("বাজেট") + 2
    assert truncate_to_played(text, cut) == "আপনার"


def test_truncation_never_returns_more_than_the_text():
    rng = random.Random(7)
    for _ in range(500):
        n = rng.randint(-3, len(REPLY) + 3)
        out = truncate_to_played(REPLY, n)
        assert REPLY.startswith(out) or out == ""
        assert len(out) <= max(0, min(n, len(REPLY)))


# ---- is_backchannel -----------------------------------------------------------------------------------------------
@pytest.mark.parametrize("text", ["hmm", "Hmm.", "mhm", "uh", "okay", "haan", "haan haan", "", "   ", "...", "[noise]"])
def test_backchannels_noise_and_empty_are_ignored_while_the_agent_speaks(text):
    assert is_backchannel(text, agent_speaking=True, agent_text_recent=REPLY) is True


def test_real_interruption_is_not_a_backchannel():
    assert is_backchannel("Haan, wait, parking hai kya?", agent_speaking=True, agent_text_recent=REPLY) is False


def test_one_word_answer_is_not_a_backchannel_when_the_agent_is_silent():
    assert is_backchannel("haan", agent_speaking=False, agent_text_recent=REPLY) is False


def test_empty_text_is_ignored_even_when_the_agent_is_silent():
    assert is_backchannel("", agent_speaking=False, agent_text_recent=None) is True


def test_echo_of_the_agents_own_voice_is_ignored():
    assert is_backchannel("starts from sixty five lakh", agent_speaking=True, agent_text_recent=REPLY) is True


def test_partial_overlap_with_new_content_is_not_echo():
    assert is_backchannel("sixty five lakh is too high", agent_speaking=True, agent_text_recent=REPLY) is False


def test_echo_needs_recent_agent_text():
    assert is_backchannel("starts from sixty five lakh", agent_speaking=True, agent_text_recent=None) is False


# ---- StopTimer: caller's first speech frame to the last agent audio frame, not the cancel call ----------------------
class FakeClock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t

    def advance_ms(self, ms):
        self.t += ms / 1000.0


def _simulate(timer, clock, cancel_after_ms, drain_ms):
    """Caller speaks over the agent. The cancel call returns after cancel_after_ms, but audio already buffered keeps
    leaving the system for drain_ms more."""
    timer.on_agent_audio_frame_out()
    clock.advance_ms(40)
    timer.on_user_speech_start()
    clock.advance_ms(cancel_after_ms)
    timer.on_cancel_called()
    for _ in range(drain_ms // 20):
        clock.advance_ms(20)
        timer.on_agent_audio_frame_out()
    timer.on_agent_audio_stopped()


def test_stop_time_runs_to_the_last_audio_frame_not_to_the_cancel_call():
    clock = FakeClock()
    timer = StopTimer(clock=clock)
    _simulate(timer, clock, cancel_after_ms=30, drain_ms=140)
    assert timer.samples_ms == [pytest.approx(170, abs=1)]  # 30 + 140, not 30


def test_samples_accumulate_and_p95_is_reported():
    clock = FakeClock()
    timer = StopTimer(clock=clock)
    rng = random.Random(11)
    for _ in range(300):
        _simulate(timer, clock, cancel_after_ms=rng.randint(10, 60), drain_ms=rng.choice([0, 20, 40, 60, 80, 100, 120]))
        clock.advance_ms(500)
    assert len(timer.samples_ms) == 300
    p95 = timer.p95_ms()
    assert 0 < p95 <= 180
    assert p95 == sorted(timer.samples_ms)[int(0.95 * 300) - 1] or p95 >= sorted(timer.samples_ms)[int(0.95 * 300) - 1] - 1e-6


def test_speech_when_agent_is_silent_records_nothing():
    clock = FakeClock()
    timer = StopTimer(clock=clock)
    timer.on_user_speech_start()
    timer.on_agent_audio_stopped()
    assert timer.samples_ms == []


def test_only_the_first_speech_frame_starts_the_clock():
    clock = FakeClock()
    timer = StopTimer(clock=clock)
    timer.on_agent_audio_frame_out()
    timer.on_user_speech_start()
    clock.advance_ms(50)
    timer.on_user_speech_start()  # later frames of the same caller turn must not restart it
    clock.advance_ms(50)
    timer.on_agent_audio_frame_out()
    timer.on_agent_audio_stopped()
    assert timer.samples_ms == [pytest.approx(100, abs=1)]


def test_p95_of_nothing_is_none():
    assert StopTimer(clock=FakeClock()).p95_ms() is None
