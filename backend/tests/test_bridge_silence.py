"""After an answered bridge transfer the AI stays silent unless the caller addresses it by name, its idle timer is paused,
and it resumes when the human leaves (app/livekit/bridge.py + agent_session.py)."""

import asyncio
import logging
import uuid
from types import SimpleNamespace

import pytest

from app.livekit.bridge import BridgeState, normalize, wake_words

agents = pytest.importorskip("livekit.agents", reason="requires livekit-agents")
agent_session = pytest.importorskip("app.livekit.agent_session")


# ---------- wake words (pure) ----------

def test_normalize():
    assert normalize("  Hey, Sahos!  Are you\tthere? ") == "hey sahos are you there"
    assert normalize("Women’s Safety") == "women's safety"
    assert normalize(None) == ""


def test_wake_words_for_a_dash_name():
    w = wake_words("Sahos – Women’s Safety Agent")
    assert "sahos" in w.names and "sahos women's safety agent" in w.names and "sahos women's safety" in w.names


def test_wake_words_strip_role_words():
    assert "order tracking" in wake_words("Order Tracking Agent").names


@pytest.mark.parametrize("name,said,expected", [
    ("Sahos – Women’s Safety Agent", "Sahos, what was the booking ID?", True),
    ("Sahos – Women’s Safety Agent", "hey sahus can you help", True),          # small speech-recognition slip
    ("Sahos – Women’s Safety Agent", "I want to book a room for friday", False),
    ("Admission Advisor", "I want admission details please", False),                   # a role word is not its name
    ("Admission Advisor", "admission advisor are you there", True),
    ("Admission Advisor", "can the AI assistant confirm the date", True),               # generic call-out
    ("Admission Advisor", "tell your assistant to hold on", False),                     # "assistant" alone is not enough
    ("Admission Advisor", "", False),
    ("Hotel Receptionist", "thank you for the receptionist", False),
])
def test_is_addressed(name, said, expected):
    assert wake_words(name).matches(said) is expected


def test_empty_name_is_safe():
    w = wake_words(None)
    assert w.names == [] and w.matches("hello") is False and w.matches("ai assistant") is True


def test_bridge_state():
    b = BridgeState()
    assert b.active is False and b.is_human("x") is False
    b.activate("transfer-1")
    assert b.active and b.is_human("transfer-1") and not b.is_human("caller-1")
    b.deactivate()
    assert b.active is False and b.human_identity is None


# ---------- the agent's turn hook ----------

class _Ctx:
    def __init__(self):
        self.added = []

    def add_message(self, *, role, content):
        self.added.append((role, content))


def _agent(name="Sahos – Women’s Safety Agent", bridge=None):
    row = SimpleNamespace(id=uuid.uuid4(), name=name, thinking_phrases_enabled=False)
    return agent_session.OmniBoundAgent(instructions="x", agent_row=row, kb_collection_ids=[], bridge=bridge)


async def test_inactive_bridge_changes_nothing():
    ctx = _Ctx()
    await _agent().on_user_turn_completed(ctx, SimpleNamespace(text_content="I want to book a room"))
    assert ctx.added == []


async def test_active_bridge_ignores_turns_not_addressed_to_the_ai(caplog):
    bridge = BridgeState()
    bridge.activate("transfer-x")
    agent = _agent(bridge=bridge)
    with caplog.at_level(logging.INFO, logger="livekit_agent_session"):
        with pytest.raises(agents.llm.StopResponse):
            await agent.on_user_turn_completed(_Ctx(), SimpleNamespace(text_content="So what is the price on Saturday?"))
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "LIVEKIT_BRIDGE_SUPPRESSED_REPLY" in text and "price on Saturday" not in text  # length only, no caller words


async def test_active_bridge_answers_when_addressed_by_name_and_adds_a_brevity_hint():
    bridge = BridgeState()
    bridge.activate("transfer-x")
    ctx = _Ctx()
    await _agent(bridge=bridge).on_user_turn_completed(ctx, SimpleNamespace(text_content="Sahos, what was my booking id?"))
    assert ctx.added and ctx.added[0][0] == "system" and "short sentences" in ctx.added[0][1]


async def test_the_ai_replies_normally_again_after_the_bridge_ends():
    bridge = BridgeState()
    bridge.activate("transfer-x")
    agent = _agent(bridge=bridge)
    bridge.deactivate()
    ctx = _Ctx()
    await agent.on_user_turn_completed(ctx, SimpleNamespace(text_content="anything at all"))
    assert ctx.added == []


# ---------- the idle watchdog must not talk (or hang up) during a bridge ----------

class _Handle:
    async def wait_for_playout(self):
        return None


class _FakeSession:
    def __init__(self):
        self.said = []

    def on(self, *a, **k):
        return None

    def say(self, text, allow_interruptions=False):
        self.said.append(text)
        return _Handle()


class _FakeRoom:
    def __init__(self):
        self.disconnected = False

    async def disconnect(self):
        self.disconnected = True


async def _run_watchdog(monkeypatch, bridge, seconds=0.25):
    real_sleep = asyncio.sleep

    async def fast_sleep(_delay):
        await real_sleep(0.001)

    monkeypatch.setattr(agent_session.asyncio, "sleep", fast_sleep)
    session, room = _FakeSession(), _FakeRoom()
    task = asyncio.ensure_future(agent_session.watch_caller_silence(session, room, uuid.uuid4(), 0.02, bridge=bridge))
    await real_sleep(seconds)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    return session, room


async def test_watchdog_stays_quiet_and_never_hangs_up_during_a_bridge(monkeypatch):
    bridge = BridgeState()
    bridge.activate("transfer-x")
    session, room = await _run_watchdog(monkeypatch, bridge)
    assert session.said == [] and room.disconnected is False


async def test_watchdog_still_reprompts_without_a_bridge(monkeypatch):
    session, _ = await _run_watchdog(monkeypatch, BridgeState())
    assert any("still there" in s for s in session.said)


# ---------- transfer tool + room events ----------

class _Room:
    def __init__(self):
        self.name = "call-x"
        self.handlers = []

    def on(self, event, cb):
        assert event == "participant_disconnected"
        self.handlers.append(cb)


class _Say:
    def __init__(self):
        self.said = []

    def say(self, text, allow_interruptions=False):
        self.said.append(text)


def _transfer_tool(monkeypatch, bridge, *, fail=False):
    from app.schemas.call_transfer import CallTransfer

    captured = {}
    monkeypatch.setattr(agent_session.agents.llm, "function_tool", lambda fn, *, raw_schema: captured.setdefault("fn", fn))

    async def dial(**kw):
        if fail:
            raise RuntimeError("SIP call failed: 486 Busy Here")

    monkeypatch.setattr(agent_session.livekit_dispatch, "dial_transfer_participant", dial)
    call_id = uuid.uuid4()
    room, session = _Room(), _Say()
    transfer = CallTransfer.model_validate({
        "name": "Sales team", "description": "d", "destinationMode": "static", "phoneNumber": "+919830012345",
        "phoneFormat": "e164", "extension": "", "handoffMode": "warm", "sipMethod": "invite", "displayedCallerId": "agent",
        "ringDurationSec": 30, "customSipHeaders": [], "talkWhileWaiting": False, "talkWhileWaitingMessage": "",
    })
    agent_session._make_transfer_tool(
        transfer, session=session, room=room, call_id=call_id, caller_phone="+91999", bridge=bridge
    )
    return captured["fn"], room, session, call_id


async def test_answered_bridge_activates_silence(monkeypatch):
    bridge = BridgeState()
    fn, room, _, call_id = _transfer_tool(monkeypatch, bridge)
    result = await fn({})
    assert bridge.active and bridge.human_identity == f"transfer-{call_id}"
    assert "stay completely silent" in result and len(room.handlers) == 1


async def test_failed_transfer_leaves_the_ai_talking(monkeypatch):
    bridge = BridgeState()
    fn, room, _, _ = _transfer_tool(monkeypatch, bridge, fail=True)
    with pytest.raises(agents.llm.ToolError):
        await fn({})
    assert bridge.active is False and room.handlers == []


async def test_human_leaving_resumes_the_ai_and_allows_a_new_transfer(monkeypatch):
    bridge = BridgeState()
    fn, room, session, call_id = _transfer_tool(monkeypatch, bridge)
    await fn({})
    room.handlers[0](SimpleNamespace(identity=f"caller-{call_id}"))      # the caller is not the human: ignored
    assert bridge.active is True and session.said == ["One moment please, I'm connecting you."]
    room.handlers[0](SimpleNamespace(identity=f"transfer-{call_id}"))    # the human hung up
    assert bridge.active is False
    assert session.said[-1] == "Is there anything else I can help you with?"
    assert "answered" in await fn({})                                      # a later request may dial again


async def test_kill_switch_keeps_the_old_behaviour(monkeypatch):
    monkeypatch.setattr(agent_session.settings, "transfer_stay_silent", False)
    bridge = BridgeState()
    fn, _, _, _ = _transfer_tool(monkeypatch, bridge)
    await fn({})
    assert bridge.active is False


# ---------- worker: the human leaving must not end the call ----------

def test_worker_ignores_the_bridge_human_but_not_the_caller():
    worker = pytest.importorskip("app.livekit.worker")
    assert worker.is_bridge_human(SimpleNamespace(identity="transfer-123")) is True
    assert worker.is_bridge_human(SimpleNamespace(identity="caller-123")) is False
    assert worker.is_bridge_human(SimpleNamespace(identity="sip_+919830012345")) is False
    assert worker.is_bridge_human(None) is False


# =====================================================================================================
# Spoken TO vs spoken ABOUT, the follow-up window and the polite check-in
# =====================================================================================================

from app.livekit.bridge import (  # noqa: E402
    ANSWER, CHECK_IN, IGNORE, ADDRESSED, MENTION, NONE, UNCLEAR, decide,
)

SAHOS = "Sahos \u2013 Women's Safety Agent"


@pytest.mark.parametrize("name,said,expected", [
    (SAHOS, "Yes we have built Sahosh for women safety", MENTION),               # the reported case: a description
    (SAHOS, "Sahosh, can you explain how the alert works?", ADDRESSED),
    (SAHOS, "Hey Sahos tell him the fee", ADDRESSED),
    (SAHOS, "Is Sahos the app you mentioned?", MENTION),
    (SAHOS, "Sahos can handle this for you", MENTION),                            # third person
    (SAHOS, "Can you help me with this, Sahos?", ADDRESSED),                      # name at the end after a comma
    (SAHOS, "hey sahus what's the booking id", ADDRESSED),                        # speech-recognition slip
    (SAHOS, "We built Sahos for safety. Sahos, what's the response time?", ADDRESSED),  # second sentence
    (SAHOS, "Sahos.", ADDRESSED),                                                  # a lone name is a summons
    (SAHOS, "I think Sahos could help here", MENTION),
    (SAHOS, "ask Sahos", UNCLEAR),
    (SAHOS, "maybe Sahos?", UNCLEAR),
    (SAHOS, "what about Sahos", MENTION),
    (SAHOS, "Sahosh is it booked", ADDRESSED),                                    # no comma: speech recognition often drops it
    (SAHOS, "Sahosh is it booked?", ADDRESSED),
    (SAHOS, "Sahosh, is it booked?", ADDRESSED),
    (SAHOS, "Sahos is the room available?", ADDRESSED),                           # a verb-first question ends with "?"
    (SAHOS, "Sahos does it work", ADDRESSED),
    (SAHOS, "Sahos was it confirmed", ADDRESSED),
    (SAHOS, "Sahos can it handle this", ADDRESSED),
    (SAHOS, "Sahos is a safety app", MENTION),                                    # still a statement about it
    (SAHOS, "Sahos is the room available", MENTION),                              # no "?" and no pronoun: reads as a statement
    (SAHOS, "so the price is nine thousand", NONE),
    ("Admission Advisor", "I want admission details", NONE),
    ("Hotel Receptionist", "thank you for the receptionist", NONE),
    ("Admission Advisor", "can the AI assistant confirm the date", ADDRESSED),   # generic call-out
    ("Admission Advisor", "the AI assistant can handle that", MENTION),
])
def test_classify_spoken_to_versus_spoken_about(name, said, expected):
    assert wake_words(name).classify(said) == expected


class _Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def _active_state(clock=None, **kw):
    state = BridgeState(clock=clock or _Clock(), **kw)
    state.activate("transfer-x")
    return state


def _filler(text):
    return text.strip().lower() in {"thanks", "ok", "okay", "thank you"}


def test_decide_answers_only_when_spoken_to():
    w, s = wake_words(SAHOS), _active_state()
    assert decide("Sahos, how does the alert work?", w, s, _filler) == ANSWER
    assert decide("Yes we have built Sahosh for women safety", w, s, _filler) == IGNORE
    assert decide("so what is the price", w, s, _filler) == IGNORE
    assert decide("", w, s, _filler) == IGNORE


def test_follow_up_window_lets_the_same_conversation_continue_without_the_name():
    clock = _Clock()
    w, s = wake_words(SAHOS), _active_state(clock)
    assert decide("and what about the date", w, s, _filler) == IGNORE            # no answer given yet: needs the name
    s.arm_follow_up()                                                            # the AI answered someone ...
    assert decide("and what about the date", w, s, _filler) == IGNORE            # ... but it has not finished speaking yet
    s.on_ai_finished_speaking(now=clock.t)                                       # ... now the 8 s window is open
    clock.t += 5
    assert decide("and what about the date", w, s, _filler) == ANSWER
    assert decide("thanks", w, s, _filler) == IGNORE                             # acknowledgements are ignored
    assert decide("we built Sahos for safety", w, s, _filler) == IGNORE          # a clear description is never answered
    clock.t += 4                                                                 # 9 s after it finished: window closed
    assert decide("and what about the date", w, s, _filler) == IGNORE


def test_the_introduction_does_not_open_the_follow_up_window():
    clock = _Clock()
    w, s = wake_words(SAHOS), _active_state(clock)
    s.on_ai_finished_speaking(now=clock.t)         # the AI finished introducing the human: nothing was armed
    assert s.follow_up_active() is False
    assert decide("Hi John, I wanted to ask about the fee", w, s, _filler) == IGNORE


def test_follow_up_can_be_switched_off():
    clock = _Clock()
    s = _active_state(clock, follow_up_s=0)
    s.arm_follow_up()
    s.on_ai_finished_speaking(now=clock.t)
    assert s.follow_up_active() is False


def test_unclear_mention_checks_in_once_then_goes_quiet_for_45_seconds():
    clock = _Clock()
    w, s = wake_words(SAHOS), _active_state(clock)
    assert decide("ask Sahos", w, s, _filler) == CHECK_IN
    s.mark_check_in()
    clock.t += 10
    assert decide("maybe Sahos?", w, s, _filler) == IGNORE                       # rate limited
    clock.t += 40
    assert decide("maybe Sahos?", w, s, _filler) == CHECK_IN                      # 50 s later it may ask again


def test_check_in_can_be_switched_off_and_never_fires_for_clear_descriptions():
    w, s = wake_words(SAHOS), _active_state()
    assert decide("ask Sahos", w, s, _filler, check_in_enabled=False) == IGNORE
    assert decide("we built Sahos for safety", w, s, _filler) == IGNORE


def test_ending_the_bridge_clears_the_conversation_state():
    clock = _Clock()
    s = _active_state(clock)
    s.mark_check_in()
    s.arm_follow_up()
    s.on_ai_finished_speaking(now=clock.t)
    s.deactivate()
    assert s.follow_up_active() is False and s.check_in_allowed() is True


# ---- the agent's turn hook with the new actions ----

class _SayingSession:
    def __init__(self):
        self.said = []

    def say(self, text, allow_interruptions=False):
        self.said.append(text)


async def test_unclear_mention_from_the_caller_gets_a_polite_check_in_and_no_llm_reply():
    bridge = BridgeState()
    bridge.activate("transfer-x")
    agent = _agent(bridge=bridge)
    session = _SayingSession()
    agent.__class__.session = property(lambda self: session)  # the Agent's session is read-only; give this test one
    try:
        with pytest.raises(agents.llm.StopResponse):
            await agent.on_user_turn_completed(_Ctx(), SimpleNamespace(text_content="ask Sahos"))
    finally:
        del agent.__class__.session
    assert session.said == ["Did you need me?"]
    assert bridge.check_in_allowed() is False  # it will not ask again for a while


async def test_a_description_of_the_agent_from_the_caller_is_ignored():
    bridge = BridgeState()
    bridge.activate("transfer-x")
    with pytest.raises(agents.llm.StopResponse):
        await _agent(bridge=bridge).on_user_turn_completed(
            _Ctx(), SimpleNamespace(text_content="Yes we have built Sahosh for women safety")
        )


async def test_an_answered_turn_arms_the_follow_up_window():
    clock = _Clock()
    bridge = BridgeState(clock=clock)
    bridge.activate("transfer-x")
    await _agent(bridge=bridge).on_user_turn_completed(_Ctx(), SimpleNamespace(text_content="Sahos, what was my booking id?"))
    bridge.on_ai_finished_speaking(now=clock.t)
    assert bridge.follow_up_active() is True


# ---- inside the follow-up window: sentences meant for the human must not be answered ----

from app.livekit.bridge import aimed_at_someone_else  # noqa: E402


def _in_follow_up_window():
    clock = _Clock()
    state = _active_state(clock)
    state.arm_follow_up()
    state.on_ai_finished_speaking(now=clock.t)
    return wake_words(SAHOS), state


@pytest.mark.parametrize("said,expected", [
    ("Okay John, so about the Saturday price, can you do a discount?", True),
    ("John, can you do a discount?", True),
    ("Hi Maria, one question", True),
    ("hey John, are you there", True),
    ("Yes, and the time?", False),            # a connector before a comma is not a name
    ("Sure, and the date?", False),
    ("and the date?", False),
    ("what about the fee?", False),
    ("", False),
    ("Okay so what about the date", False),   # no comma: nothing says it is aimed at a named person
])
def test_aimed_at_someone_else(said, expected):
    assert aimed_at_someone_else(said) is expected


def test_the_reported_scenario_the_ai_stays_out_of_the_callers_talk_with_the_human():
    w, s = _in_follow_up_window()
    assert decide("Okay John, so about the Saturday price, can you do a discount?", w, s, _filler) == IGNORE
    assert decide("John, can you do a discount?", w, s, _filler) == IGNORE
    assert decide("Hi Maria, one question", w, s, _filler) == IGNORE


def test_quick_follow_ups_for_the_ai_still_work():
    w, s = _in_follow_up_window()
    assert decide("and the date?", w, s, _filler) == ANSWER
    assert decide("what about the fee?", w, s, _filler) == ANSWER
    assert decide("yes, and the time?", w, s, _filler) == ANSWER


def test_a_long_nameless_sentence_is_not_a_quick_follow_up():
    w, s = _in_follow_up_window()
    long_one = "and what about the rest of the fee for that one"   # 11 words
    assert decide(long_one, w, s, _filler) == IGNORE
    assert decide(long_one, w, s, _filler, follow_up_max_words=0) == ANSWER   # 0 = no length limit


def test_the_name_always_wins_even_in_a_long_sentence_about_someone_else():
    w, s = _in_follow_up_window()
    assert decide("Sahos, what about the discount for John today please?", w, s, _filler) == ANSWER


def test_fillers_and_descriptions_are_still_ignored_in_the_window():
    w, s = _in_follow_up_window()
    assert decide("thanks", w, s, _filler) == IGNORE
    assert decide("we built Sahos for safety", w, s, _filler) == IGNORE


def test_outside_the_window_nothing_changed():
    w, s = wake_words(SAHOS), _active_state()
    assert decide("and the date?", w, s, _filler) == IGNORE


# ---- hush: the human tells the AI to stop and wait ----

from app.livekit.bridge import HUSH, RESUME, detect_command  # noqa: E402


@pytest.mark.parametrize("said,speaking,hushed,expected", [
    ("Sahosh, please be silent, I will tell", False, False, HUSH),
    ("Sahos, one second", False, False, HUSH),
    ("Sahos, hold on", False, False, HUSH),
    ("Sahos can you wait", False, False, HUSH),
    ("Sahos, give me a moment", False, False, HUSH),
    ("be quiet", True, False, HUSH),               # no name needed while the AI is speaking
    ("be quiet", False, False, None),
    ("one second", True, False, None),             # no name and not a strong word: probably said to the caller
    ("we built Sahos for safety", False, False, None),
    ("Sahos, what's the booking id?", False, False, None),
    ("Sahos, one second while I explain the whole long story to the caller about the price", False, False, None),
    ("Sahos, go ahead", False, True, RESUME),
    ("Sahos, continue", False, True, RESUME),
    ("Sahos, hold on", False, True, HUSH),         # already hushed: reported again so the timer can be extended
    ("one second", False, True, None),
    ("Sahos go ahead", False, False, None),        # nothing to resume: an ordinary addressed sentence
])
def test_detect_command(said, speaking, hushed, expected):
    assert detect_command(said, wake_words(SAHOS), ai_speaking=speaking, hushed=hushed) == expected


def test_hush_state_with_a_fake_clock():
    clock = _Clock()
    s = _active_state(clock)
    s.arm_follow_up()
    s.on_ai_finished_speaking(now=clock.t)
    assert s.follow_up_active() is True
    assert s.hush() is True and s.hushed() is True
    assert s.follow_up_active() is False            # a hush closes the follow-up window
    clock.t += 30
    assert s.hush() is False                        # a repeat only extends the timer
    clock.t += 59
    assert s.hushed() is True                       # 89 s after the start, but the timer was extended at 30 s
    clock.t += 2
    assert s.hushed() is False                      # and it expires on its own
    s.hush()
    s.deactivate()
    assert s.hushed() is False


def test_a_direct_question_by_name_overrides_the_hush_everything_weaker_stays_ignored():
    clock = _Clock()
    w, s = wake_words(SAHOS), _active_state(clock)
    s.hush()
    assert decide("and the check-in time?", w, s, _filler) == IGNORE
    assert decide("ask Sahos", w, s, _filler) == IGNORE                  # unclear: no check-in while hushed
    assert decide("we built Sahos for safety", w, s, _filler) == IGNORE
    assert s.hushed() is True
    assert decide("Sahos, what's the check-in time?", w, s, _filler) == ANSWER
    assert s.hushed() is False                                           # the caller's question lifted it


def test_after_the_hush_expires_normal_behaviour_returns():
    clock = _Clock()
    w, s = wake_words(SAHOS), _active_state(clock)
    s.hush()
    clock.t += 61
    assert decide("ask Sahos", w, s, _filler) == CHECK_IN


async def test_the_callers_sentences_are_ignored_while_hushed_except_a_direct_call_by_name():
    bridge = BridgeState()
    bridge.activate("transfer-x")
    bridge.hush()
    with pytest.raises(agents.llm.StopResponse):
        await _agent(bridge=bridge).on_user_turn_completed(_Ctx(), SimpleNamespace(text_content="and what about the date?"))
    ctx = _Ctx()
    await _agent(bridge=bridge).on_user_turn_completed(ctx, SimpleNamespace(text_content="Sahos, what about the date?"))
    assert ctx.added and bridge.hushed() is False


def test_the_reported_sequence_hushed_then_a_named_question_then_a_nameless_follow_up():
    """Hush active -> 'Sahosh is it booked' (name, no comma) is answered and lifts the hush -> a short nameless follow-up
    is answered within 8 s of the AI finishing, but not later."""
    clock = _Clock()
    w, s = wake_words(SAHOS), _active_state(clock)
    s.hush()
    assert decide("what's the check-in time?", w, s, _filler) == IGNORE            # nameless while hushed: ignored
    assert decide("Sahosh is it booked", w, s, _filler) == ANSWER                  # the name overrides the hush
    assert s.hushed() is False
    s.arm_follow_up()                                                              # what the turn hook does on an answer
    s.on_ai_finished_speaking(now=clock.t)                                         # the AI finished saying "Yes."
    clock.t += 5
    assert decide("what's the check-in time?", w, s, _filler) == ANSWER            # within 8 s: no name needed
    s.arm_follow_up()
    s.on_ai_finished_speaking(now=clock.t)
    clock.t += 9
    assert decide("what's the check-in time?", w, s, _filler) == IGNORE            # after 8 s it needs the name again
