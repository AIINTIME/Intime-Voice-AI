"""H17: the SDK-bound wiring (session listeners, ack playback, speaking rate, endpointing offset, filler gate, lexicon transform).
Written before the code. No live call: the session, TTS and call-audio handle are fakes."""

from __future__ import annotations

import asyncio
import io
import logging
import time
import wave
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, PropertyMock, patch

import pytest

pytest.importorskip("livekit.agents", reason="requires livekit-agents + plugins")

from app.config import settings
from app.dynamics import session_hooks as hooks
from app.dynamics.controller import build_dynamics
from app.dynamics.lexicon import Lexicon
from app.livekit import thinking_phrases as tp

agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")

BEHAVIOURS = ("bargein", "acks", "fillers", "endpointing", "pacing", "lexicon")


class Clock:
    def __init__(self, t=1000.0):
        self.t = t

    def __call__(self):
        return self.t


def _row(**o):
    base = dict(
        id="agent-1", tenant_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", primary_language="Hindi", languages=[], stt_language=None,
        endpointing_timeout_ms=600, formality_level="medium", verbosity_level="medium", thinking_phrases_enabled=True,
        thinking_phrases_custom=[], tts_speaking_rate=1.0,
        adaptive_interruption=True,  # smart interruption follows the agent's Adaptive Interruption switch
    )
    base.update(o)
    return SimpleNamespace(**base)


@pytest.fixture
def all_on(monkeypatch):
    monkeypatch.setattr(settings, "dynamics_enabled", True)
    for b in BEHAVIOURS:
        monkeypatch.setattr(settings, f"dynamics_{b}_enabled", True)


def _wav(ms=200, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b"\x00\x00" * (rate * ms // 1000))
    return buf.getvalue()


class FakeCallAudio:
    def __init__(self, clip=None, boom=False):
        self.clip, self.boom, self.asked = clip, boom, []

    async def get(self, text, language=None, *, fixed=True):
        self.asked.append((text, language))
        if self.boom:
            raise RuntimeError("cache down")
        return self.clip


# ---- controller additions ---------------------------------------------------------------------------------------------------
def test_endpoint_offset_is_added_to_the_content_aware_profile_then_clamped(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    c.on_agent_audio_started()
    clock.t += 0.3
    c.on_user_speech_start()  # cut-off: 600 -> 700, offset +100
    fast = {"mode": "fixed", "min_delay": 0.4}
    patient = {"mode": "dynamic", "min_delay": 0.6, "max_delay": 2.0, "alpha": 0.9}
    assert c.apply_to_profile(fast)["min_delay"] == pytest.approx(0.5)
    out = c.apply_to_profile(patient)
    assert out["min_delay"] == pytest.approx(0.7) and out["max_delay"] == 2.0 and out["mode"] == "dynamic"
    assert fast["min_delay"] == 0.4  # the input is never mutated


def test_negative_offset_and_both_bounds(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    for _ in range(40):  # many long waits drive the endpoint to its floor (300)
        c.on_user_speech_end()
        clock.t += 2.0
        c.on_agent_audio_started()
        c.on_agent_audio_stopped()
    assert c.endpoint_ms == 300
    assert c.apply_to_profile({"mode": "fixed", "min_delay": 0.4})["min_delay"] == pytest.approx(0.3, abs=1e-9)
    assert c.apply_to_profile({"mode": "fixed", "min_delay": 0.05})["min_delay"] == pytest.approx(0.3, abs=1e-9)
    assert c.apply_to_profile({"mode": "fixed", "min_delay": 2.0})["min_delay"] == pytest.approx(0.9, abs=1e-9)


def test_max_delay_never_falls_below_min_delay(all_on):
    c = build_dynamics(_row())
    out = c.apply_to_profile({"mode": "dynamic", "min_delay": 0.8, "max_delay": 0.5})
    assert out["max_delay"] >= out["min_delay"]


def test_profile_is_untouched_when_the_endpointing_flag_is_off(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_endpointing_enabled", False)
    c = build_dynamics(_row())
    profile = {"mode": "fixed", "min_delay": 0.4}
    assert c.apply_to_profile(profile) == profile


def test_stt_language_is_used_when_the_turn_gives_none(all_on):
    clock = Clock()
    c = build_dynamics(_row(primary_language="English"), clock=clock)
    c.note_stt_language("bn")
    c.on_user_speech_start()
    clock.t += 9.0
    c.on_user_speech_end()
    d = c.on_user_turn_completed("budget family timeline")
    assert c.state.language == "bengali" and d.ack_text


def test_on_agent_interrupted_counts_one_talkover_and_arms_the_flag_once(all_on):
    c = build_dynamics(_row())
    c.on_agent_interrupted()
    assert c.state.talkovers == 1
    assert c.on_user_turn_completed("ruko ruko", language="hi").interrupt_line  # an interrupt phrase after a talkover
    assert c.on_user_turn_completed("ruko ruko", language="hi").interrupt_line is None  # the flag is spent


# ---- session listeners ------------------------------------------------------------------------------------------------------
def _session():
    handlers = {}
    session = MagicMock()
    session.on.side_effect = lambda event, fn=None: handlers.__setitem__(event, fn)
    return session, handlers


def test_listeners_feed_the_controller(all_on):
    clock = Clock()
    c = build_dynamics(_row(), clock=clock)
    session, h = _session()
    hooks.attach_listeners(session, c)
    assert set(h) >= {"user_state_changed", "agent_state_changed", "conversation_item_added", "user_input_transcribed"}

    h["agent_state_changed"](SimpleNamespace(old_state="thinking", new_state="speaking"))
    assert c._agent_active is True
    clock.t += 0.3
    h["user_state_changed"](SimpleNamespace(old_state="listening", new_state="speaking"))
    assert c.endpoint_ms == 700  # the caller resumed 0.3 s after the agent started: a cut-off
    h["user_state_changed"](SimpleNamespace(old_state="speaking", new_state="listening"))
    assert c._last_user_end is not None
    h["agent_state_changed"](SimpleNamespace(old_state="speaking", new_state="listening"))
    assert c._agent_active is False


def test_assistant_items_classify_the_line_and_an_interrupted_one_counts_a_talkover(all_on):
    c = build_dynamics(_row())
    session, h = _session()
    hooks.attach_listeners(session, c)
    h["conversation_item_added"](SimpleNamespace(item=SimpleNamespace(role="assistant", text_content="What is your phone number?", interrupted=False)))
    assert c.state.last_agent_kind == "number" and c.state.talkovers == 0
    h["conversation_item_added"](SimpleNamespace(item=SimpleNamespace(role="assistant", text_content="The 3 BHK starts from sixty five lakh", interrupted=True)))
    assert c.state.last_agent_kind == "price" and c.state.talkovers == 1


def test_items_without_text_or_role_are_ignored_without_error(all_on):
    c = build_dynamics(_row())
    session, h = _session()
    hooks.attach_listeners(session, c)
    h["conversation_item_added"](SimpleNamespace(item=SimpleNamespace(type="agent_handoff")))
    h["conversation_item_added"](SimpleNamespace(item=SimpleNamespace(role="assistant", text_content=None, interrupted=False)))
    h["conversation_item_added"](SimpleNamespace(item=SimpleNamespace(role="user", text_content="hello", interrupted=False)))
    assert c.state.last_agent_kind == "none"


def test_only_final_transcripts_set_the_language(all_on):
    c = build_dynamics(_row(primary_language="English"))
    session, h = _session()
    hooks.attach_listeners(session, c)
    h["user_input_transcribed"](SimpleNamespace(transcript="x", is_final=False, language="bn"))
    assert c._stt_language is None
    h["user_input_transcribed"](SimpleNamespace(transcript="x", is_final=True, language="bn"))
    assert c._stt_language == "bn"


def test_listener_errors_never_escape(all_on):
    c = build_dynamics(_row())
    session, h = _session()
    hooks.attach_listeners(session, c)
    h["agent_state_changed"](object())
    h["user_state_changed"](None)
    h["conversation_item_added"](object())
    h["user_input_transcribed"](object())


def test_detach_removes_every_listener(all_on):
    c = build_dynamics(_row())
    session, h = _session()
    detach = hooks.attach_listeners(session, c)
    detach()
    removed = {call.args[0] for call in session.off.call_args_list}
    assert removed >= {"user_state_changed", "agent_state_changed", "conversation_item_added", "user_input_transcribed"}


# ---- playing an ack from the cache -------------------------------------------------------------------------------------------
async def test_a_cached_clip_is_played_with_audio_and_kept_out_of_chat_history():
    session = MagicMock()
    ca = FakeCallAudio(clip=_wav())
    assert await hooks.play_cached_line(session, ca, "haan ji", "hindi") is True
    assert ca.asked == [("haan ji", "hindi")]
    args, kwargs = session.say.call_args
    assert args[0] == "haan ji" and kwargs["add_to_chat_ctx"] is False and kwargs["allow_interruptions"] is True
    frames = [f async for f in kwargs["audio"]]
    assert frames and frames[0].sample_rate == 16000


async def test_no_clip_means_no_ack_and_never_live_tts():
    session = MagicMock()
    assert await hooks.play_cached_line(session, FakeCallAudio(clip=None), "haan ji", "hindi") is False
    session.say.assert_not_called()


async def test_no_handle_means_no_ack():
    session = MagicMock()
    assert await hooks.play_cached_line(session, None, "haan ji", "hindi") is False
    session.say.assert_not_called()


async def test_a_failing_cache_or_session_never_raises():
    session = MagicMock()
    assert await hooks.play_cached_line(session, FakeCallAudio(boom=True), "haan ji", "hindi") is False
    session.say.side_effect = RuntimeError("session closed")
    assert await hooks.play_cached_line(session, FakeCallAudio(clip=_wav()), "haan ji", "hindi") is False


# ---- speaking rate -----------------------------------------------------------------------------------------------------------
class SpeedTTS:
    def __init__(self):
        self.calls = []

    def update_options(self, *, voice=None, speed=None):
        self.calls.append(speed)


class OtherTTS:
    def update_options(self, *, voice=None, speaking_rate=None):
        raise AssertionError("must not be called: it has no speed option")


def test_speed_is_applied_once_and_not_repeated_for_the_same_rate():
    tts, applier = SpeedTTS(), hooks.RateApplier()
    assert applier.apply(tts, 0.9) is True
    assert applier.apply(tts, 0.9) is False
    assert applier.apply(tts, 1.05) is True
    assert tts.calls == [0.9, 1.05]


def test_the_agents_own_base_rate_is_kept_as_a_factor():
    tts, applier = SpeedTTS(), hooks.RateApplier(base_rate=1.2)
    applier.apply(tts, 0.9)
    assert tts.calls == [pytest.approx(1.08)]


def test_a_tts_with_no_speed_option_is_left_alone_and_logged_once(caplog):
    caplog.set_level(logging.INFO)
    applier = hooks.RateApplier()
    assert applier.apply(OtherTTS(), 0.9) is False
    assert applier.apply(OtherTTS(), 1.05) is False
    assert len([r for r in caplog.records if "PACING_UNSUPPORTED" in r.getMessage()]) == 1


def test_missing_or_broken_tts_never_raises():
    applier = hooks.RateApplier()
    assert applier.apply(None, 0.9) is False
    assert applier.apply(object(), 0.9) is False

    class Boom:
        def update_options(self, *, speed=None):
            raise RuntimeError("provider down")

    assert hooks.RateApplier().apply(Boom(), 0.9) is False


# ---- OmniBoundAgent turn hook ---------------------------------------------------------------------------------------------------
def _agent(row, dynamics=None, call_audio=None):
    a = agent_session.OmniBoundAgent(instructions="x", agent_row=row, kb_collection_ids=[])
    a.dynamics = dynamics
    a.call_audio = call_audio
    return a


def _turn(agent, text="mera budget thoda tight hai family badi hai", seconds=9.0, clock=None, tts=None, language="hi"):
    session = MagicMock()
    turn_ctx = MagicMock()
    msg = SimpleNamespace(text_content=text)
    dyn = agent.dynamics
    if dyn is not None and clock is not None:
        dyn.on_user_speech_start()
        clock.t += seconds
        dyn.on_user_speech_end()
        dyn.note_stt_language(language)

    async def go():
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session), patch.object(
            agent_session.OmniBoundAgent, "tts", new_callable=PropertyMock, return_value=tts
        ):
            await agent._apply_dynamics(turn_ctx, msg)

    asyncio.run(go())
    return session, turn_ctx


def test_a_long_turn_plays_the_cached_ack_first(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    ca = FakeCallAudio(clip=_wav())
    session, turn_ctx = _turn(_agent(_row(), dyn, ca), clock=clock)
    assert ca.asked == [("haan ji", "hindi")]
    session.say.assert_called_once()


def test_no_clip_cached_means_the_ack_is_skipped(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    session, _ = _turn(_agent(_row(), dyn, FakeCallAudio(clip=None)), clock=clock)
    session.say.assert_not_called()


def test_a_listening_word_that_stopped_the_agent_adds_a_carry_on_instruction(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    dyn.on_agent_text("The hostel fee is paid every term")
    dyn.on_agent_interrupted()
    _session_, turn_ctx = _turn(_agent(_row(), dyn, FakeCallAudio()), text="okay", clock=clock, seconds=1.0, language="en")
    turn_ctx.add_message.assert_called_once()
    kwargs = turn_ctx.add_message.call_args.kwargs
    assert kwargs["role"] == "system" and "carry on" in kwargs["content"].lower()


def test_an_interrupt_phrase_plays_the_cached_line_and_stops_the_model_reply(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    dyn.on_agent_interrupted()
    ca = FakeCallAudio(clip=_wav())
    agent = _agent(_row(), dyn, ca)
    with pytest.raises(agent_session.agents.llm.StopResponse):
        _turn(agent, text="Wait, wait, wait.", clock=clock, seconds=1.0, language="en")
    assert ca.asked and ca.asked[0][0] in dyn.cfg.interrupt_lines["english"] and ca.asked[0][1] == "english"


def test_an_interrupt_phrase_with_no_cached_clip_says_the_line_with_the_live_voice(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(primary_language="English"), clock=clock)
    dyn.on_agent_interrupted()
    agent = _agent(_row(primary_language="English"), dyn, FakeCallAudio(clip=None))
    session = MagicMock()
    turn_ctx = MagicMock()

    async def go():
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            await agent._apply_dynamics(turn_ctx, SimpleNamespace(text_content="please listen"))

    with pytest.raises(agent_session.agents.llm.StopResponse):
        asyncio.run(go())
    args, kwargs = session.say.call_args
    assert args[0] in dyn.cfg.interrupt_lines["english"] and kwargs["add_to_chat_ctx"] is False and kwargs["allow_interruptions"] is True


def test_a_content_turn_after_a_talkover_is_answered_by_the_model(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    dyn.on_agent_interrupted()
    session, turn_ctx = _turn(_agent(_row(), dyn, FakeCallAudio(clip=_wav())), text="Wait, what is the hostel fee?", clock=clock, seconds=1.0, language="en")
    session.say.assert_not_called()
    turn_ctx.add_message.assert_not_called()


def test_the_speaking_rate_is_applied_after_two_repeat_requests(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    tts = SpeedTTS()
    agent = _agent(_row(), dyn, FakeCallAudio())
    _turn(agent, text="phir se bolo", clock=clock, seconds=1.0, tts=tts)
    _turn(agent, text="can you repeat that", clock=clock, seconds=1.0, tts=tts)
    assert tts.calls and tts.calls[-1] == pytest.approx(0.9)


def test_nothing_happens_without_a_controller():
    session, turn_ctx = _turn(_agent(_row(), None, FakeCallAudio(clip=_wav())))
    session.say.assert_not_called()
    turn_ctx.add_message.assert_not_called()


def test_nothing_happens_while_a_human_is_bridged_in(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    agent = _agent(_row(), dyn, FakeCallAudio(clip=_wav()))
    agent.bridge.active = True
    session, _ = _turn(agent, clock=clock)
    session.say.assert_not_called()


def test_a_failure_inside_the_hook_never_breaks_the_turn(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    dyn.on_user_turn_completed = MagicMock(side_effect=RuntimeError("boom"))  # type: ignore[method-assign]
    _turn(_agent(_row(), dyn, FakeCallAudio(clip=_wav())), clock=None)  # must not raise


# ---- endpointing offset on the real function ---------------------------------------------------------------------------------
def test_content_aware_endpointing_adds_the_callers_offset(all_on):
    clock = Clock()
    dyn = build_dynamics(_row(), clock=clock)
    dyn.on_agent_audio_started()
    clock.t += 0.3
    dyn.on_user_speech_start()  # +100
    agent = SimpleNamespace(_turn_handling={}, dynamics=dyn)
    session = SimpleNamespace(current_agent=agent)
    agent_session._apply_content_aware_endpointing(session, "Tell me about your family.")
    assert agent._turn_handling["endpointing"]["min_delay"] == pytest.approx(0.5)
    agent_session._apply_content_aware_endpointing(session, "What is your phone number?")
    assert agent._turn_handling["endpointing"]["min_delay"] == pytest.approx(0.7)
    assert agent_session._FAST_ENDPOINTING["min_delay"] == 0.4  # module constants are never mutated


def test_content_aware_endpointing_is_unchanged_without_a_controller():
    agent = SimpleNamespace(_turn_handling={})
    agent_session._apply_content_aware_endpointing(SimpleNamespace(current_agent=agent), "Tell me about your family.")
    assert agent._turn_handling["endpointing"] == agent_session._FAST_ENDPOINTING


# ---- fillers on the KB search -------------------------------------------------------------------------------------------------
def _run_search(agent, search_seconds, delay=0.05):
    session = MagicMock()

    def fake_search(query, top_k, collection_ids, tenant_id=None):
        time.sleep(search_seconds)
        return ("kb text",)

    async def go():
        with patch.object(agent_session, "_cached_kb_search_texts", fake_search), patch.object(
            agent_session.settings, "thinking_phrase_delay_s", delay
        ), patch.object(agent_session.settings, "kb_timeout_s", 5.0), patch.object(
            agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session
        ):
            return await agent._search_kb("what is the fee")

    asyncio.run(go())
    return session


def test_with_fillers_on_a_search_under_700ms_gets_no_filler_even_if_the_old_delay_is_shorter(all_on):
    dyn = build_dynamics(_row())
    session = _run_search(_agent(_row(), dyn), search_seconds=0.3, delay=0.05)
    session.say.assert_not_called()


def test_with_fillers_on_a_search_over_700ms_speaks_one_filler_in_the_callers_language(all_on):
    dyn = build_dynamics(_row(primary_language="English"))
    dyn.state.language = "bengali"  # the caller is speaking Bengali
    session = _run_search(_agent(_row(primary_language="English"), dyn), search_seconds=1.0, delay=0.05)
    session.say.assert_called_once()
    args, kwargs = session.say.call_args
    bengali = {p for tiers in tp.BANK["bengali"].values() for tier in tiers for p in tier}
    assert args[0] in bengali and kwargs["add_to_chat_ctx"] is False and kwargs["allow_interruptions"] is True


def test_a_cached_filler_clip_is_played_with_audio(all_on):
    dyn = build_dynamics(_row())
    ca = FakeCallAudio(clip=_wav())
    session = _run_search(_agent(_row(), dyn, ca), search_seconds=1.0, delay=0.05)
    session.say.assert_called_once()
    assert "audio" in session.say.call_args.kwargs and ca.asked


def test_with_fillers_flag_off_the_old_behaviour_stays(all_on, monkeypatch):
    monkeypatch.setattr(settings, "dynamics_fillers_enabled", False)
    dyn = build_dynamics(_row())
    session = _run_search(_agent(_row(primary_language="English"), dyn), search_seconds=0.4, delay=0.05)
    session.say.assert_called_once()  # existing thinking-phrase path, exactly as before


def test_filler_flag_never_adds_a_filler_when_the_agent_has_thinking_phrases_off(all_on):
    dyn = build_dynamics(_row(thinking_phrases_enabled=False))
    session = _run_search(_agent(_row(thinking_phrases_enabled=False), dyn), search_seconds=1.0, delay=0.05)
    session.say.assert_not_called()


# ---- build helpers ---------------------------------------------------------------------------------------------------------------
def test_build_dynamics_for_agent_is_none_when_nothing_is_on_for_the_agent():
    assert agent_session._build_dynamics_for(_row(adaptive_interruption=False), "call-1") is None


def test_build_dynamics_for_agent_binds_the_tenants_lexicon(all_on):
    with patch("app.dynamics.lexicon_db.lexicon_for_tenant", return_value=Lexicon({"BHK": "bee aitch kay"}, "v3")) as fetch:
        dyn = agent_session._build_dynamics_for(_row(), "call-1")
    assert dyn.tts_transform("a 3 BHK flat") == "a 3 bee aitch kay flat"
    assert fetch.call_args.args[0] == _row().tenant_id


def test_a_failing_lexicon_load_still_gives_a_controller_with_no_lexicon(all_on):
    with patch("app.dynamics.lexicon_db.lexicon_for_tenant", side_effect=RuntimeError("db down")):
        dyn = agent_session._build_dynamics_for(_row(), "call-1")
    assert dyn is not None and dyn.tts_transform("a 3 BHK flat") == "a 3 BHK flat"


def test_dynamics_wording_is_registered_for_the_audio_cache_by_switch(all_on, monkeypatch):
    from app.tts import call_audio

    row = _row(thinking_phrases_enabled=False)
    call_audio.clear_line_providers()
    try:
        agent_session._build_dynamics_for(row, "call-1")
        lines = call_audio.fixed_lines_for_agent(row)
        assert "haan ji" in lines.get("hindi", [])  # acks (env flag)
        assert "Okay, sure. Please go ahead." in lines.get("english", [])  # interrupt lines (agent has Adaptive Interruption on)
        monkeypatch.setattr(settings, "dynamics_acks_enabled", False)
        lines = call_audio.fixed_lines_for_agent(row)
        assert "haan ji" not in lines.get("hindi", []) and "Okay, sure. Please go ahead." in lines.get("english", [])
        # an agent with Adaptive Interruption off gets neither
        assert call_audio.fixed_lines_for_agent(_row(thinking_phrases_enabled=False, adaptive_interruption=False)) == {}
    finally:
        call_audio.clear_line_providers()


def test_the_lexicon_transform_is_added_before_the_normaliser_and_follows_the_live_controller(all_on):
    dyn = build_dynamics(_row(), lexicon_getter=lambda: Lexicon({"BHK": "bee aitch kay"}, "v1"))
    captured = {}
    fake_session = MagicMock()
    fake_session.current_agent = SimpleNamespace(dynamics=dyn)

    def fake_agent_session(**kwargs):
        captured.update(kwargs)
        return fake_session

    row = SimpleNamespace(
        id="a1", primary_language="English", languages=[], stt_language=None, expressive_enabled=False,
        turn_detection_model="multilingual_vad", endpointing_mode="fixed", endpointing_timeout_ms=500, endpointing_min_ms=500,
        endpointing_max_ms=3000, adaptive_interruption=False, interruption_min_duration_sec=0.3, interruption_min_words=1,
    )
    with patch.object(agent_session.agents, "AgentSession", fake_agent_session), patch.object(
        agent_session.settings, "tts_normalize_enabled", True
    ):
        agent_session.build_session(row, object())
    transforms = captured["tts_text_transforms"]
    names = [getattr(t, "__qualname__", t) for t in transforms]
    lex_idx = next(i for i, n in enumerate(names) if "make_lexicon_transform" in str(n))
    norm_idx = next(i for i, n in enumerate(names) if "make_tts_transform" in str(n))
    assert lex_idx < norm_idx

    async def run():
        async def src():
            yield "a 3 BHK flat "

        return "".join([c async for c in transforms[lex_idx](src())])

    assert asyncio.run(run()) == "a 3 bee aitch kay flat "


def _interruption_options(**row_over):
    captured = {}
    row = SimpleNamespace(
        id="a1", primary_language="English", languages=[], stt_language=None, expressive_enabled=False,
        turn_detection_model="multilingual_vad", endpointing_mode="fixed", endpointing_timeout_ms=500, endpointing_min_ms=500,
        endpointing_max_ms=3000, adaptive_interruption=False, interruption_min_duration_sec=0.9, interruption_min_words=2,
    )
    for k, v in row_over.items():
        setattr(row, k, v)
    with patch.object(agent_session.agents, "AgentSession", lambda **kw: captured.update(kw) or MagicMock()):
        agent_session.build_session(row, object())
    return captured["turn_handling"]["interruption"]


def test_adaptive_interruption_uses_the_fixed_detector_values_not_the_saved_ones():
    opts = _interruption_options(adaptive_interruption=True)
    assert opts["mode"] == "adaptive" and opts["min_words"] == 0
    assert opts["min_duration"] == settings.interrupt_min_duration_s


def test_without_adaptive_interruption_the_saved_min_duration_and_words_are_used():
    opts = _interruption_options(adaptive_interruption=False)
    assert opts["mode"] == "vad" and opts["min_duration"] == 0.9 and opts["min_words"] == 2


def test_no_lexicon_transform_when_the_flag_is_off():
    captured = {}
    row = SimpleNamespace(
        id="a1", primary_language="English", languages=[], stt_language=None, expressive_enabled=False,
        turn_detection_model="multilingual_vad", endpointing_mode="fixed", endpointing_timeout_ms=500, endpointing_min_ms=500,
        endpointing_max_ms=3000, adaptive_interruption=False, interruption_min_duration_sec=0.3, interruption_min_words=1,
    )
    with patch.object(agent_session.agents, "AgentSession", lambda **kw: captured.update(kw) or MagicMock()), patch.object(
        agent_session.settings, "tts_normalize_enabled", True
    ):
        agent_session.build_session(row, object())
    assert not any("make_lexicon_transform" in str(getattr(t, "__qualname__", t)) for t in captured["tts_text_transforms"])


# ---- the hooks are really called, in the right order -----------------------------------------------------------------------
def test_the_turn_hook_runs_dynamics_before_the_kb_step(all_on):
    order = []
    agent = _agent(_row(), build_dynamics(_row()), FakeCallAudio())

    async def fake_apply(turn_ctx, msg):
        order.append("dynamics")

    async def fake_ground(turn_ctx, msg):
        order.append("ground")
        return False

    agent._apply_dynamics = fake_apply  # type: ignore[method-assign]
    agent._ground_turn = fake_ground  # type: ignore[method-assign]
    agent._observe_escalation = lambda *a, **k: order.append("escalation")  # type: ignore[method-assign]
    agent._observe_guard_turn = lambda *a, **k: order.append("guard")  # type: ignore[method-assign]
    asyncio.run(agent.on_user_turn_completed(MagicMock(), SimpleNamespace(text_content="hello")))
    assert order == ["guard", "dynamics", "ground", "escalation"]


def test_build_agent_passes_the_controller_to_the_agent():
    """build_agent is too heavy to run here, so this reads its source: the OmniBoundAgent call must carry dynamics=dynamics."""
    import ast
    import inspect
    import textwrap

    tree = ast.parse(textwrap.dedent(inspect.getsource(agent_session.build_agent)))
    calls = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and getattr(n.func, "id", "") == "OmniBoundAgent"]
    assert calls and any(k.arg == "dynamics" for k in calls[0].keywords)
    assert "_build_dynamics_for" in inspect.getsource(agent_session.build_agent)


def test_on_enter_attaches_and_on_exit_detaches_the_listeners(all_on):
    dyn = build_dynamics(_row())
    agent = _agent(_row(), dyn)
    session, handlers = _session()

    async def go():
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            await agent.on_enter()
            assert "agent_state_changed" in handlers
            await agent.on_exit()

    asyncio.run(go())
    assert {c.args[0] for c in session.off.call_args_list} >= {"agent_state_changed", "user_state_changed"}


def test_on_enter_attaches_nothing_without_a_controller():
    agent = _agent(_row(), None)
    session, handlers = _session()

    async def go():
        with patch.object(agent_session.OmniBoundAgent, "session", new_callable=PropertyMock, return_value=session):
            await agent.on_enter()

    asyncio.run(go())
    assert "agent_state_changed" not in handlers
