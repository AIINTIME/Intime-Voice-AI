"""Struggle signals, escalation and handoff decisions (app/livekit/escalation.py) and the shadow hook on OmniBoundAgent.
Plain functions and a state object: no network, no LiveKit session. English word lists only (Phase 0, Option A).
"""

import logging
from types import SimpleNamespace

import pytest

from app.livekit import escalation as esc
from app.livekit.bridge import BridgeState

A = esc.Action


def _state(handoff="off", transfer=False, **cfg):
    return esc.EscalationState(esc.EscalationConfig(**cfg), handoff_mode=handoff, has_transfer=transfer)


# ---------------------------------------------------------------------------------------------
# detectors
# ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    ["this is not working", "You did not understand me", "that's useless", "I already told you my account number", "how many times do I have to say it"],
)
def test_frustration_phrases_are_caught(text):
    assert esc.is_frustrated(text)


@pytest.mark.parametrize("text", ["can you call me again tomorrow", "what are your opening hours", "it is working fine now", "thanks"])
def test_ordinary_speech_is_not_frustration(text):
    assert not esc.is_frustrated(text)


@pytest.mark.parametrize(
    "text",
    ["I want to speak to a real person", "let me talk to a human", "connect me to a manager please", "I need a human agent", "get me a live agent", "transfer me to someone"],
)
def test_requests_for_a_human_are_caught(text):
    assert esc.asks_for_human(text)


@pytest.mark.parametrize("text", ["are you a human", "is this a real person", "what is a human resources policy", "tell me about your agent program"])
def test_questions_about_the_bot_or_unrelated_words_are_not_a_request(text):
    assert not esc.asks_for_human(text)


@pytest.mark.parametrize(
    "text",
    ["I'm not sure about that.", "I am not sure", "Sorry, I don't have that information.", "I can’t help with that.", "I couldn't find anything on it"],
)
def test_hedges_in_the_agents_reply_are_caught(text):
    assert esc.is_hedge(text)


@pytest.mark.parametrize("text", ["Your order ships on Monday.", "Sure, I can help with that.", ""])
def test_a_confident_reply_is_not_a_hedge(text):
    assert not esc.is_hedge(text)


def test_repeat_detection():
    prev = esc._content_tokens("what are your opening hours today")
    assert esc.is_repeat(prev, esc._content_tokens("what are your opening hours today please"))
    assert not esc.is_repeat(prev, esc._content_tokens("where is your office located"))
    assert not esc.is_repeat(esc._content_tokens("yes"), esc._content_tokens("yes"))  # too short
    digits = esc._content_tokens("9 8 7 6 5 4")
    assert not esc.is_repeat(digits, digits)  # a number read out twice is not a repeat


def test_question_shape():
    assert esc.looks_like_question("how much is it")
    assert esc.looks_like_question("is it open?")
    assert not esc.looks_like_question("I live in Kolkata")


# ---------------------------------------------------------------------------------------------
# scoring
# ---------------------------------------------------------------------------------------------


def test_each_signal_adds_its_points_and_a_clean_turn_takes_one_off():
    s = _state()
    s.on_user_turn("what are your opening hours today")  # clean
    d = s.on_user_turn("what are your opening hours today please")  # repeat = 2
    assert esc.SIG_REPEAT in d.signals and d.score == 2
    d = s.on_user_turn("my pincode is 700091")  # clean: 2 -> 1
    assert d.signals == () and d.score == 1
    d = s.on_user_turn("ok thanks")  # clean: 1 -> 0
    assert d.score == 0
    d = s.on_user_turn("what time do you close")  # clean: stays at floor 0
    assert d.score == 0


def test_frustration_is_worth_three():
    d = _state().on_user_turn("this is useless")
    assert d.signals == (esc.SIG_FRUSTRATION,) and d.score == 3


def test_a_hedge_is_counted_on_the_next_caller_turn_not_at_once():
    s = _state()
    s.observe_agent_reply("I'm not sure about that.")
    assert s.score == 0
    d = s.on_user_turn("so what should I do")
    assert esc.SIG_HEDGE in d.signals and d.score == 2
    d = s.on_user_turn("and what about delivery")
    assert esc.SIG_HEDGE not in d.signals  # counted once


def test_tool_failure_counts_but_a_failed_transfer_does_not():
    s = _state()
    s.observe_tool_result("book_slot", True)
    assert esc.SIG_TOOL_FAILURE in s.on_user_turn("please try that again for me").signals
    s.observe_tool_result("transfer_to_sales_team", True)
    d = s.on_user_turn("hello are you there")
    assert esc.SIG_TOOL_FAILURE not in d.signals and s.cooldown > 0
    s.observe_tool_result("book_slot", False)  # a good tool result is ignored
    assert esc.SIG_TOOL_FAILURE not in s.on_user_turn("okay so what next").signals


def test_one_interruption_is_not_a_signal_two_are():
    s = _state()
    s.observe_interruption()
    assert esc.SIG_INTERRUPTIONS not in s.on_user_turn("wait let me ask something else").signals
    s.observe_interruption()
    s.observe_interruption()
    assert esc.SIG_INTERRUPTIONS in s.on_user_turn("no listen to me for a second").signals


def test_filler_turns_never_count_as_a_repeat():
    s = _state()
    s.on_user_turn("okay")
    assert esc.SIG_REPEAT not in s.on_user_turn("okay").signals


def test_kb_empty_alone_is_weak_and_does_not_escalate():
    d = _state().on_user_turn("do you ship to Mars", kb_empty=True)
    assert d.signals == (esc.SIG_KB_EMPTY,) and d.score == 1
    assert d.action == A.STAY and not d.force_standard


# ---------------------------------------------------------------------------------------------
# escalation to the bigger model
# ---------------------------------------------------------------------------------------------


def test_a_struggle_moves_the_call_to_the_bigger_model_for_the_next_three_turns():
    s = _state()
    d = s.on_user_turn("this is useless")  # 3 >= 2
    assert d.action == A.ESCALATE_MODEL and d.force_standard
    forced = [s.on_user_turn(t).force_standard for t in ("what about prices", "and delivery", "and returns", "and warranty")]
    assert forced == [True, True, True, False]  # the trigger turn plus the next three are forced, then it recovers


def test_trouble_that_keeps_coming_keeps_the_bigger_model():
    s = _state()
    s.on_user_turn("this is useless")
    for _ in range(5):
        assert s.on_user_turn("you did not understand me").force_standard


# ---------------------------------------------------------------------------------------------
# handoff
# ---------------------------------------------------------------------------------------------


def test_nothing_is_handed_off_when_handoff_is_off_or_there_is_no_transfer():
    for s in (_state(handoff="off", transfer=True), _state(handoff="shadow", transfer=False)):
        for t in ("this is useless", "you did not understand me", "I want to speak to a real person", "this is not working"):
            assert s.on_user_turn(t).action in (A.STAY, A.ESCALATE_MODEL)


def test_a_human_is_offered_only_after_the_bigger_model_has_answered():
    s = _state(handoff="shadow", transfer=True)
    d1 = s.on_user_turn("this is useless")  # score 3: escalate, no offer yet
    assert d1.action == A.ESCALATE_MODEL
    d2 = s.on_user_turn("you did not understand me at all")  # score 6, bigger model has answered turn 1
    assert d2.action == A.OFFER_HANDOFF and d2.force_standard


def test_a_single_struggle_never_hands_off():
    s = _state(handoff="shadow", transfer=True)
    assert s.on_user_turn("this is useless").action == A.ESCALATE_MODEL


def test_an_offer_is_followed_by_reminders_then_a_cooldown():
    s = _state(handoff="shadow", transfer=True)
    s.on_user_turn("this is useless")
    assert s.on_user_turn("you did not understand me at all").action == A.OFFER_HANDOFF
    r1 = s.on_user_turn("hmm what are the charges")
    r2 = s.on_user_turn("and the delivery time")
    assert r1.offer_reminder and r2.offer_reminder and r1.action == r2.action == A.STAY
    assert s.cooldown == s.config.cooldown_turns  # declined or ignored: no new offer for a while


def test_style_now_transfers_without_asking():
    s = _state(handoff="shadow", transfer=True, handoff_style="now")
    s.on_user_turn("this is useless")
    assert s.on_user_turn("you did not understand me at all").action == A.HANDOFF_NOW


def test_an_explicit_request_transfers_at_once_with_no_score():
    s = _state(handoff="shadow", transfer=True)
    d = s.on_user_turn("I want to speak to a real person")
    assert d.action == A.HANDOFF_NOW and esc.SIG_HUMAN_REQUEST in d.signals and d.score == 0


def test_a_failed_transfer_pauses_handoff_for_a_few_turns():
    s = _state(handoff="shadow", transfer=True)
    s.note_transfer_failed()
    assert s.on_user_turn("let me talk to a human").action == A.STAY
    assert s.on_user_turn("please connect me to a manager").action == A.STAY
    assert s.on_user_turn("I want a real person").action == A.STAY
    assert s.on_user_turn("I want a real person").action == A.HANDOFF_NOW


def test_automatic_offers_are_capped_per_call():
    s = _state(handoff="shadow", transfer=True, max_handoff_attempts=1, cooldown_turns=0, offer_window_turns=1)
    s.on_user_turn("this is useless")
    assert s.on_user_turn("you did not understand me at all").action == A.OFFER_HANDOFF
    s.on_user_turn("ok")
    for _ in range(4):
        assert s.on_user_turn("this is still useless").action != A.OFFER_HANDOFF


def test_an_agent_on_its_own_top_model_can_hand_off_once_it_has_replied():
    s = _state(handoff="shadow", transfer=True)
    s.has_light_model = False
    assert s.on_user_turn("this is useless").action == A.STAY  # no earlier reply to judge yet
    assert s.on_user_turn("you did not understand me at all").action == A.OFFER_HANDOFF


@pytest.mark.parametrize(
    "mode,agent,allowed,expected",
    [
        ("off", "a1", "a1", "off"),
        ("shadow", "a1", "", "shadow"),
        ("on", "a1", "", "shadow"),  # not on the allow list: held at shadow
        ("on", "a1", "a2, a1", "on"),
        ("on", "a1", ["a1"], "on"),
        ("bogus", "a1", "a1", "off"),
        (None, "a1", "a1", "off"),
    ],
)
def test_handoff_mode_per_agent(mode, agent, allowed, expected):
    assert esc.effective_handoff_mode(mode, agent, allowed) == expected


# ---------------------------------------------------------------------------------------------
# fixed text, logs and audit
# ---------------------------------------------------------------------------------------------


def test_instructions_are_fixed_text_and_most_important_signal_wins():
    s = _state()
    s.on_user_turn("what are your opening hours today")
    d = s.on_user_turn("what are your opening hours today you did not understand")  # frustration + repeat
    assert esc.instruction_for(d) == esc.INSTRUCTIONS[esc.SIG_FRUSTRATION]
    assert esc.instruction_for(_state().on_user_turn("what time do you open")) is None


def test_instruction_text_never_contains_caller_words():
    s = _state(handoff="shadow", transfer=True)
    secret = "zebra-quartz-9981"
    d = s.on_user_turn(f"{secret} this is useless")
    assert secret not in (esc.instruction_for(d) or "")
    assert secret not in esc.log_line("a1", "shadow", d, "shadow")
    assert all(secret not in str(item) for item in s.history)


def test_log_line_and_summary_use_names_and_numbers_only():
    s = _state(handoff="shadow", transfer=True)
    d = s.on_user_turn("this is useless")
    line = esc.log_line("a1", "shadow", d, s.handoff_mode)
    assert "LIVEKIT_ESCALATION" in line and "action=escalate_model" in line and "signals=frustration" in line
    frag = esc.summary_fragment(s)
    assert "esc_turns=1" in frag and "esc_escalate=1" in frag and "esc_max_score=3" in frag


def test_audit_events_have_the_timeline_shape_and_no_text():
    s = _state()
    s.on_user_turn("this is useless")
    t0 = s.history[0]["t"] - 5.0
    ids = iter(["e1", "e2"])
    events = esc.audit_events(s, t0, lambda: next(ids))
    assert events[0]["id"] == "e1" and events[0]["type"] == "escalation" and events[0]["lane"] == "events"
    assert 4.9 < events[0]["start"] < 5.5
    assert events[0]["data"]["signals"] == ["frustration"] and "t" not in events[0]["data"]


def test_config_from_settings_reads_the_settings():
    from app.config import settings

    cfg = esc.EscalationConfig.from_settings(settings)
    assert cfg.escalate_score == settings.llm_routing_escalate_score
    assert cfg.weights[esc.SIG_FRUSTRATION] == settings.llm_routing_weight_frustration
    assert cfg.handoff_style in ("offer", "now")


def test_default_settings_leave_handoff_off_and_a_clean_default_state():
    from app.config import settings

    assert settings.llm_routing_handoff_mode == "off" and settings.llm_routing_handoff_agent_ids == ""


# ---------------------------------------------------------------------------------------------
# the shadow hook on OmniBoundAgent
# ---------------------------------------------------------------------------------------------


def _agent(state, kb_ids=()):
    from app.livekit.agent_session import OmniBoundAgent

    agent = OmniBoundAgent.__new__(OmniBoundAgent)  # skip LiveKit's Agent.__init__: only the turn hook is under test
    agent._agent_row = SimpleNamespace(id="agent-1")
    agent._kb_collection_ids = tuple(kb_ids)
    agent.bridge = BridgeState()
    agent.escalation = state
    return agent


def _msg(text):
    return SimpleNamespace(text_content=text)


async def test_the_turn_hook_scores_the_turn_even_when_there_is_no_kb(caplog):
    state = _state()
    agent = _agent(state, kb_ids=())  # the early-return path
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        await agent.on_user_turn_completed(None, _msg("this is useless"))
    assert state.turns == 1 and state.score == 3
    assert any("LIVEKIT_ESCALATION " in r.getMessage() for r in caplog.records)


async def test_the_turn_hook_does_nothing_for_an_agent_with_routing_off():
    agent = _agent(None)
    await agent.on_user_turn_completed(None, _msg("this is useless"))  # no state: no error, no effect


async def test_the_turn_hook_is_silent_while_a_human_is_on_the_call():
    state = _state()
    agent = _agent(state)
    agent._observe_escalation(_msg("this is useless"), False)
    assert state.turns == 1
    agent.bridge.active = True
    agent._observe_escalation(_msg("this is useless"), False)
    assert state.turns == 1


async def test_a_scoring_bug_never_breaks_the_turn():
    class Boom(esc.EscalationState):
        def on_user_turn(self, *a, **k):
            raise RuntimeError("boom")

    agent = _agent(Boom())
    await agent.on_user_turn_completed(None, _msg("hello"))  # must not raise


async def test_kb_empty_only_counts_on_a_question_turn():
    state = _state()
    agent = _agent(state)
    agent._observe_escalation(_msg("I live in Kolkata"), True)
    assert esc.SIG_KB_EMPTY not in state.history[-1]["signals"]
    agent._observe_escalation(_msg("do you ship to Kolkata?"), True)
    assert esc.SIG_KB_EMPTY in state.history[-1]["signals"]
