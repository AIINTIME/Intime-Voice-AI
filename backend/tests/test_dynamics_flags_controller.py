"""H17: flags, the controller, scenarios S1 to S6 end to end, and the no-call-content log rule (written before the code)."""

from __future__ import annotations

import logging
from types import SimpleNamespace

import pytest

from app.config import settings
from app.dynamics import flags
from app.dynamics.controller import DynamicsController, build_dynamics

BEHAVIOURS = ("bargein", "acks", "fillers", "endpointing", "pacing", "lexicon")


class Clock:
    def __init__(self, t=1000.0):
        self.t = t

    def __call__(self):
        return self.t


def _row(**o):
    base = dict(
        id="agent-1", tenant_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", primary_language="Hindi", languages=[], stt_language=None,
        endpointing_timeout_ms=600, formality_level="medium", verbosity_level="medium",
        adaptive_interruption=True,  # smart interruption follows the agent's Adaptive Interruption switch
    )
    base.update(o)
    return SimpleNamespace(**base)


@pytest.fixture
def all_on(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", True)
    for b in BEHAVIOURS:
        monkeypatch.setattr(settings, f"dynamics_{b}_enabled", True)


# ---- Task 1: flags ----------------------------------------------------------------------------------------------------
def test_env_defaults_smart_interruption_is_on_and_the_rest_are_off():
    assert settings.dynamics_enabled is True
    assert settings.dynamics_bargein_enabled is True
    for b in ("acks", "fillers", "endpointing", "pacing", "lexicon"):
        assert getattr(settings, f"dynamics_{b}_enabled") is False
        assert flags.behaviour_enabled(b) is False


def test_smart_interruption_needs_the_agents_adaptive_interruption_switch():
    assert flags.behaviour_enabled("bargein") is False  # no agent row
    assert flags.behaviour_enabled("bargein", _row(adaptive_interruption=False)) is False
    assert flags.behaviour_enabled("bargein", _row()) is True
    assert flags.any_enabled(_row(adaptive_interruption=False)) is False
    assert flags.any_enabled(_row()) is True


def test_the_env_kill_switch_beats_the_agents_switch(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_bargein_enabled", False)
    assert flags.behaviour_enabled("bargein", _row()) is False


def test_master_off_turns_every_behaviour_off_whatever_the_individual_flag_says(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", False)
    for b in BEHAVIOURS:
        monkeypatch.setattr(settings, f"dynamics_{b}_enabled", True)
        assert flags.behaviour_enabled(b) is False
    assert flags.any_enabled() is False


def test_master_on_but_an_individual_flag_off_keeps_that_behaviour_off(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", True)
    monkeypatch.setattr(settings, "dynamics_acks_enabled", True)
    assert flags.behaviour_enabled("acks") is True
    for b in BEHAVIOURS:
        if b != "acks":
            assert flags.behaviour_enabled(b) is False
    assert flags.any_enabled() is True


def test_unknown_behaviour_is_off():
    assert flags.behaviour_enabled("nonsense") is False


def test_build_dynamics_is_none_for_an_agent_without_adaptive_interruption():
    assert build_dynamics(_row(adaptive_interruption=False)) is None


def test_build_dynamics_is_none_when_the_master_switch_is_off(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", False)
    assert build_dynamics(_row()) is None


def test_build_dynamics_is_none_when_master_on_but_no_behaviour_on(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", True)
    monkeypatch.setattr(settings, "dynamics_bargein_enabled", False)
    assert build_dynamics(_row()) is None


def test_build_dynamics_exists_when_something_is_on(all_on):
    assert isinstance(build_dynamics(_row()), DynamicsController)


# ---- controller: S1 endpointing end to end -----------------------------------------------------------------------------
def test_s1_priya_is_cut_off_so_her_endpoint_goes_up_100_and_stays_per_caller(all_on):
    clock = Clock()
    priya = build_dynamics(_row(), clock=clock)
    other = build_dynamics(_row(), clock=clock)
    assert priya.endpoint_ms == 600
    # she pauses 0.7 s; the agent jumps in; she resumes 0.4 s later
    priya.on_agent_audio_started()
    clock.t += 0.4
    priya.on_user_speech_start()
    assert priya.endpoint_ms == 700
    assert other.endpoint_ms == 600


def test_s1_a_long_wait_shortens_the_endpoint_by_50(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_user_speech_end()
    clock.t += 1.5
    c.on_agent_audio_started()
    assert c.endpoint_ms == 550


def test_a_normal_gap_changes_nothing(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_user_speech_end()
    clock.t += 0.8
    c.on_agent_audio_started()
    assert c.endpoint_ms == 600


def test_endpointing_flag_off_freezes_the_endpoint(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_endpointing_enabled", False)
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_agent_audio_started()
    clock.t += 0.3
    c.on_user_speech_start()
    assert c.endpoint_ms == 600


def test_starting_endpoint_comes_from_the_tier_when_the_agent_has_one(all_on):
    assert build_dynamics(_row(), tier="premium").endpoint_ms == 500
    assert build_dynamics(_row(), tier="standard").endpoint_ms == 550


# ---- controller: S2 / S3 acknowledgements ---------------------------------------------------------------------------------
def _speak_turn(c, clock, seconds, text, language="hi"):
    c.on_user_speech_start()
    clock.t += seconds
    c.on_user_speech_end()
    return c.on_user_turn_completed(text, language=language)


def test_s2_a_9_second_turn_gets_an_ack_in_the_callers_language(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    d = _speak_turn(c, clock, 9.0, "mera budget thoda tight hai family badi hai aur timeline abhi clear nahi hai")
    assert d.ack_text
    from app.dynamics.config import get_config

    assert d.ack_text in get_config().ack_wording["hindi"]


def test_s2_second_turn_within_8_seconds_gets_none(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    assert _speak_turn(c, clock, 9.0, "budget family timeline").ack_text
    # a 6.5 s turn is long enough for an ack, but it ends 6.5 s after the last one: inside the 8 s gap
    assert _speak_turn(c, clock, 6.5, "budget family timeline").ack_text is None
    # a further 6.5 s turn ends 13 s after the ack: allowed again
    assert _speak_turn(c, clock, 6.5, "budget family timeline").ack_text


def test_s3_digits_get_no_ack(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    assert _speak_turn(c, clock, 12.0, "nau aath saat chhe paanch").ack_text is None


def test_s3_after_the_agent_asked_for_a_phone_number_no_ack(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_agent_text("What is your phone number?")
    assert _speak_turn(c, clock, 12.0, "it is a long story about my family and budget").ack_text is None


def test_the_language_follows_the_caller_each_turn(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _speak_turn(c, clock, 9.0, "budget family timeline", language="bn")
    assert c.state.language == "bengali"
    clock.t += 20
    d = _speak_turn(c, clock, 9.0, "budget family timeline", language="en-IN")
    assert c.state.language == "english" and d.ack_text


def test_an_unknown_reported_language_keeps_the_last_known_one(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _speak_turn(c, clock, 1.0, "hello", language="hi")
    _speak_turn(c, clock, 1.0, "hello", language=None)
    assert c.state.language == "hindi"


def test_acks_flag_off_gives_no_ack(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_acks_enabled", False)
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    assert _speak_turn(c, clock, 9.0, "budget family timeline").ack_text is None


# ---- controller: barge-in -----------------------------------------------------------------------------------------------------
def _talk_over(c, clock):
    """The caller starts talking while the agent speaks and the agent stops."""
    c.on_agent_audio_started()
    clock.t += 3.0
    c.on_user_speech_start()
    c.on_agent_audio_stopped(interrupted=True)


def test_an_interrupt_phrase_after_a_talkover_gets_the_cached_line_and_no_reply(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _talk_over(c, clock)
    d = c.on_user_turn_completed("Wait, wait, wait.", language="en")
    assert d.interrupt_line in c.cfg.interrupt_lines["english"]
    assert d.add_instruction is None
    assert c.state.talkovers == 1 and c.state.interrupt_lines == 1


def test_hindi_and_bengali_interrupt_phrases_get_a_line_in_their_language(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _talk_over(c, clock)
    d = c.on_user_turn_completed("ruko ruko", language="hi")
    assert d.interrupt_line in c.cfg.interrupt_lines["hindi"]
    c = build_dynamics(_row(primary_language="Bengali"), clock=clock)
    _talk_over(c, clock)
    d = c.on_user_turn_completed("দাঁড়ান", language="bn")
    assert d.interrupt_line in c.cfg.interrupt_lines["bengali"]


def test_the_interrupt_line_rotates(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    seen = []
    for _ in range(3):
        _talk_over(c, clock)
        seen.append(c.on_user_turn_completed("please listen", language="en").interrupt_line)
    lines = c.cfg.interrupt_lines["english"]
    assert seen == [lines[i % len(lines)] for i in range(3)]


def test_a_content_turn_after_a_talkover_is_answered_normally(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _talk_over(c, clock)
    d = c.on_user_turn_completed("Wait, what is the hostel fee?", language="en")
    assert d.interrupt_line is None and d.add_instruction is None
    assert c.state.talkovers == 1


def test_a_listening_word_that_stopped_the_agent_by_mistake_makes_it_carry_on(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_agent_text("The hostel fee is paid every term")
    _talk_over(c, clock)
    d = c.on_user_turn_completed("okay", language="en")
    assert d.interrupt_line is None
    assert d.add_instruction and "carry on" in d.add_instruction.lower()


def test_the_flag_is_for_one_turn_only(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _talk_over(c, clock)
    assert c.on_user_turn_completed("wait wait", language="en").interrupt_line
    assert c.on_user_turn_completed("wait wait", language="en").interrupt_line is None  # no new talkover


def test_no_talkover_means_no_line_even_for_an_interrupt_phrase(all_on):
    c = build_dynamics(_row(), clock=Clock())
    d = c.on_user_turn_completed("wait wait", language="en")
    assert d.interrupt_line is None and d.add_instruction is None


def test_nothing_happens_when_the_agent_has_adaptive_interruption_off(all_on):
    clock = Clock()
    c = build_dynamics(_row(adaptive_interruption=False), clock=clock)
    assert c is not None  # other behaviours (all_on) still build it
    _talk_over(c, clock)
    d = c.on_user_turn_completed("wait wait", language="en")
    assert d.interrupt_line is None and d.add_instruction is None and c.state.talkovers == 0


def test_no_line_when_bargein_env_flag_is_off(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_bargein_enabled", False)
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _talk_over(c, clock)
    assert c.on_user_turn_completed("wait wait", language="en").interrupt_line is None


def test_a_backchannel_is_not_counted_as_a_talkover(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_agent_text("The 3 BHK starts from sixty five lakh rupees")
    assert c.is_backchannel("hmm", agent_speaking=True) is True
    assert c.is_backchannel("starts from sixty five lakh", agent_speaking=True) is True
    assert c.is_backchannel("parking hai kya", agent_speaking=True) is False


# ---- controller: S4 fillers, pacing, S6 lexicon -------------------------------------------------------------------------------
def test_s4_tool_span_over_700ms_gives_a_filler_in_the_callers_language(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _speak_turn(c, clock, 1.0, "is saturday at 11 free", language="hi")
    assert c.on_tool_span_start(expected_ms=1200)
    c.on_tool_span_end()
    assert c.on_tool_span_start(expected_ms=300) is None


def test_s4_no_span_no_filler_and_a_finished_span_gives_none(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_tool_span_end()  # nothing running: must not raise or play anything
    assert c.state.language == "hindi"


def test_fillers_flag_off_gives_none(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_fillers_enabled", False)
    assert build_dynamics(_row()).on_tool_span_start(expected_ms=1200) is None


def test_pacing_after_two_repeat_requests(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    assert _speak_turn(c, clock, 2.0, "phir se bolo").speaking_rate in (None, 1.0)
    assert _speak_turn(c, clock, 2.0, "can you repeat that").speaking_rate == 0.9
    assert c.state.repeat_count == 2


def test_pacing_flag_off_never_changes_the_rate(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_pacing_enabled", False)
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    _speak_turn(c, clock, 2.0, "phir se bolo")
    assert _speak_turn(c, clock, 2.0, "can you repeat that").speaking_rate is None


def test_s6_tts_transform_applies_the_lexicon_when_on(all_on):
    from app.dynamics.lexicon import Lexicon

    c = build_dynamics(_row(), lexicon_getter=lambda: Lexicon({"BHK": "bee aitch kay"}, "v1"))
    assert c.tts_transform("The 3 BHK is nice") == "The 3 bee aitch kay is nice"


def test_s6_lexicon_flag_off_leaves_text_alone(all_on, monkeypatch):
    from app.dynamics.lexicon import Lexicon

    monkeypatch.setattr(settings, "dynamics_lexicon_enabled", False)
    c = build_dynamics(_row(), lexicon_getter=lambda: Lexicon({"BHK": "bee aitch kay"}, "v1"))
    assert c.tts_transform("The 3 BHK is nice") == "The 3 BHK is nice"


# ---- the controller never raises ------------------------------------------------------------------------------------------------
def test_garbage_inputs_never_raise(all_on):
    c = build_dynamics(_row())
    c.on_user_turn_completed(None, language=object())  # type: ignore[arg-type]
    c.on_agent_text(None)  # type: ignore[arg-type]
    c.on_tool_span_start(expected_ms="x")  # type: ignore[arg-type]
    c.on_user_speech_end()
    c.on_user_speech_end()
    c.on_agent_audio_stopped()
    assert c.tts_transform(None) in (None, "")  # type: ignore[arg-type]


# ---- no call content in any log line -----------------------------------------------------------------------------------------------
def test_no_log_line_contains_call_content(all_on, caplog):
    caplog.set_level(logging.DEBUG)
    secret_words = "SENTINEL-WORDS-do-not-log"
    phone = "9876543210"
    name = "Ravi Kumar Sharma"
    clock = Clock()
    c = build_dynamics(_row(), clock=clock, lexicon_getter=lambda: None)
    c.on_agent_text(f"What is your phone number {name}?")
    c.on_agent_audio_started()
    clock.t += 0.3
    c.on_user_speech_start()
    c.on_agent_audio_stopped(interrupted=True)
    for text in (f"{secret_words} {phone}", f"my name is {name} phir se bolo", "budget family timeline " + secret_words):
        c.on_user_speech_start()
        clock.t += 9.0
        c.on_user_speech_end()
        c.on_user_turn_completed(text, language="hi")
        clock.t += 20
    c.on_tool_span_start(expected_ms=1500)
    c.tts_transform(f"{secret_words} {phone} {name}")
    c.is_backchannel(secret_words, agent_speaking=True)
    joined = " ".join(r.getMessage() for r in caplog.records)
    for forbidden in (secret_words, "SENTINEL", phone, "Ravi", "Sharma", "phir se bolo"):
        assert forbidden not in joined
    assert "LIVEKIT_DYNAMICS" in joined  # it does log, just never content
