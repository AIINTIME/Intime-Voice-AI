"""Struggle signals, model escalation and human handoff for blended routing (the engine only).

One EscalationState lives for one call. After every caller turn it reads a few plain-text signals, keeps a "trouble
score", and says what should happen next: stay, move to the agent's own (bigger) model, offer a human, or transfer.

Why plain rules and not an LLM judge: an LLM call adds 300 to 600 ms to every turn of a voice call.

This file decides. It never speaks, never switches a model and never starts a transfer. The caller of `on_user_turn`
(OmniBoundAgent) logs the decision in shadow mode and, in a later phase, acts on it. Nothing here touches a call by
itself, and an agent with routing "off" never creates a state.

English word lists only (Phase 0 decision, Option A). Hindi and Bengali lists are added later, after a native speaker
reviews real phrases from shadow transcripts [TO CONFIRM]. A non-English turn simply fires no phrase signal.

The caller's words never appear in a decision, a log line or an instruction. Only signal names and numbers do.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any

from app.livekit import kb_gate

# ---------------------------------------------------------------------------------------------
# Signal names (also the words written to logs and the call's audit trail)
# ---------------------------------------------------------------------------------------------

SIG_REPEAT = "repeat"
SIG_FRUSTRATION = "frustration"
SIG_HEDGE = "hedge"
SIG_TOOL_FAILURE = "tool_failure"
SIG_KB_EMPTY = "kb_empty"
SIG_INTERRUPTIONS = "interruptions"
SIG_HUMAN_REQUEST = "human_request"

# A turn counts as "struggling" when a signal worth at least this much fired.
STRUGGLE_MIN_WEIGHT = 2

DEFAULT_WEIGHTS: dict[str, int] = {
    SIG_REPEAT: 2,
    SIG_FRUSTRATION: 3,
    SIG_HEDGE: 2,
    SIG_TOOL_FAILURE: 2,
    SIG_KB_EMPTY: 1,
    SIG_INTERRUPTIONS: 1,
}


class Action(str, Enum):
    STAY = "stay"
    ESCALATE_MODEL = "escalate_model"
    OFFER_HANDOFF = "offer_handoff"
    HANDOFF_NOW = "handoff_now"


# ---------------------------------------------------------------------------------------------
# English word lists. Matched on kb_gate.normalize()d text (lower case, no punctuation, apostrophes kept).
# ---------------------------------------------------------------------------------------------

_FRUSTRATION_PHRASES = (
    "not working", "doesn't work", "does not work", "didn't work", "did not work", "isn't working",
    "you didn't understand", "you did not understand", "you don't understand", "you do not understand",
    "you are not listening", "you're not listening", "not listening to me", "i already told you",
    "i have already told you", "i just told you", "again and again", "how many times", "waste of time",
    "this is wrong", "that is wrong", "that's wrong", "makes no sense", "this is not helping", "not helping",
)
_FRUSTRATION_WORDS = frozenset("useless stupid ridiculous frustrated frustrating annoying pathetic hopeless".split())

# Asks for a person. "Framed" patterns carry a verb ("speak to", "I want"), so they are a request. "Bare" patterns
# ("a real person", "human agent") could also be a question about the bot ("is this a real person?"), so they are
# ignored when the turn opens like a question about what the caller is talking to.
_HUMAN_FRAMED_PATTERNS = tuple(
    re.compile(p)
    for p in (
        r"\b(speak|talk|connect|transfer|put|get)\b.{0,30}\b(human|person|people|agent|representative|someone|somebody|manager|supervisor|executive)\b",
        r"\b(i|we) (want|need|would like) (a|an|the|to)? ?(human|person|real person|manager|supervisor|representative|agent)\b",
    )
)
_HUMAN_BARE_PATTERNS = tuple(
    re.compile(p)
    for p in (
        r"\b(real|live) (person|human|agent|people)\b",
        r"\bhuman (agent|representative|being|operator)\b",
        r"\b(customer care|customer service|support) (executive|agent|representative)\b",
    )
)
_ABOUT_THE_BOT_OPENERS = ("are you", "is this", "is it", "is that", "am i talking", "am i speaking", "am i chatting", "are we")

# Phrases in the AGENT's reply that mean "I could not answer". Matched as whole phrases.
_HEDGE_PHRASES = (
    "i'm not sure", "i am not sure", "not sure about that", "i don't know", "i do not know",
    "i don't have that", "i do not have that", "i don't have the information", "i do not have the information",
    "i don't have information", "i do not have information", "i don't have access", "i do not have access",
    "i can't help", "i cannot help", "i can't answer", "i cannot answer", "i can't find", "i couldn't find",
    "i could not find", "i'm unable to", "i am unable to", "i'm not able to", "i am not able to",
    "i'm afraid i", "i am afraid i",
)

_QUESTION_STARTERS = frozenset(
    "what when where who whom whose which how is are do does did can could will would should tell may".split()
)


def _padded(text: str) -> str:
    return f" {kb_gate.normalize(text)} "


def is_frustrated(text: str) -> bool:
    padded = _padded(text)
    if any(f" {p} " in padded for p in _FRUSTRATION_PHRASES):
        return True
    return any(tok in _FRUSTRATION_WORDS for tok in padded.split())


def asks_for_human(text: str) -> bool:
    norm = kb_gate.normalize(text)
    if any(p.search(norm) for p in _HUMAN_FRAMED_PATTERNS):
        return True
    if norm.startswith(_ABOUT_THE_BOT_OPENERS):
        return False
    return any(p.search(norm) for p in _HUMAN_BARE_PATTERNS)


def is_hedge(agent_text: str) -> bool:
    padded = _padded(agent_text)
    return any(f" {p} " in padded for p in _HEDGE_PHRASES)


def looks_like_question(text: str) -> bool:
    if any(q in text for q in kb_gate._QUESTION_MARKS):
        return True
    tokens = kb_gate.normalize(text).split()
    return bool(tokens) and tokens[0] in _QUESTION_STARTERS


def _content_tokens(text: str) -> list[str]:
    return kb_gate.normalize(text).split()


def is_repeat(previous: list[str], current: list[str], *, min_tokens: int = 3, overlap: float = 0.6) -> bool:
    """True when two caller turns share at least `overlap` of their words (Jaccard). Short turns never count, and a
    turn that is mostly digits (a number read out twice) never counts."""
    if len(previous) < min_tokens or len(current) < min_tokens:
        return False
    if sum(t.isdigit() for t in current) * 2 > len(current):
        return False
    a, b = set(previous), set(current)
    union = a | b
    return bool(union) and (len(a & b) / len(union)) >= overlap


# ---------------------------------------------------------------------------------------------
# Fixed instructions. Fixed text only: caller words are never copied into them.
# ---------------------------------------------------------------------------------------------

INSTRUCTIONS: dict[str, str] = {
    SIG_REPEAT: (
        "The caller repeated the question. Do not repeat your last answer. Answer differently and briefly, "
        "or ask one clarifying question."
    ),
    SIG_FRUSTRATION: "The caller is frustrated. Apologise once in a few words, then solve the issue. No long apology.",
    SIG_HEDGE: (
        "Your last answer was uncertain. Answer only from the knowledge base. If you still cannot, offer a human."
    ),
    SIG_KB_EMPTY: (
        "No knowledge base match. Do not guess. Say you do not have this detail and offer a human or a message."
    ),
    SIG_INTERRUPTIONS: "The caller keeps interrupting. Give the key point first, in one short sentence.",
}
OFFER_INSTRUCTION = (
    "Say briefly that you could not fully help, and ask if the caller would like to be connected to a colleague. "
    "Do not transfer until the caller agrees. If the caller agrees, call the transfer tool. If not, keep helping."
)
OFFER_REMINDER = (
    "You offered to connect the caller to a colleague. If the caller agrees, call the transfer tool now. "
    "If the caller declines, keep helping and do not offer again for now."
)
HANDOFF_NOW_INSTRUCTION = (
    "The caller needs a human. Tell the caller in one short sentence that you are connecting them to a colleague, "
    "then call the transfer tool. Do not say the connecting message again after that, the tool says it."
)


def instruction_for(decision: "Decision") -> str | None:
    """The fixed text to add to the model's context for this turn, or None. Used by the live phases only."""
    if decision.action == Action.HANDOFF_NOW:
        return HANDOFF_NOW_INSTRUCTION
    if decision.action == Action.OFFER_HANDOFF:
        return OFFER_INSTRUCTION
    if decision.offer_reminder:
        return OFFER_REMINDER
    # Most important signal first, at most one instruction per turn so the prompt stays short.
    for name in (SIG_FRUSTRATION, SIG_REPEAT, SIG_HEDGE, SIG_KB_EMPTY, SIG_INTERRUPTIONS):
        if name in decision.signals:
            return INSTRUCTIONS[name]
    return None


# ---------------------------------------------------------------------------------------------
# Settings and state
# ---------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class EscalationConfig:
    weights: dict[str, int] = field(default_factory=lambda: dict(DEFAULT_WEIGHTS))
    escalate_score: int = 2
    handoff_score: int = 5
    sticky_turns: int = 3
    cooldown_turns: int = 3
    max_handoff_attempts: int = 2
    offer_window_turns: int = 2
    repeat_overlap: float = 0.6
    repeat_min_tokens: int = 3
    interruptions_for_signal: int = 2
    handoff_style: str = "offer"  # "offer" (ask first) or "now" (transfer straight away)

    @classmethod
    def from_settings(cls, s: Any) -> "EscalationConfig":
        weights = dict(DEFAULT_WEIGHTS)
        weights.update(
            {
                SIG_REPEAT: s.llm_routing_weight_repeat,
                SIG_FRUSTRATION: s.llm_routing_weight_frustration,
                SIG_HEDGE: s.llm_routing_weight_hedge,
                SIG_TOOL_FAILURE: s.llm_routing_weight_tool_failure,
                SIG_KB_EMPTY: s.llm_routing_weight_kb_empty,
                SIG_INTERRUPTIONS: s.llm_routing_weight_interruptions,
            }
        )
        return cls(
            weights=weights,
            escalate_score=s.llm_routing_escalate_score,
            handoff_score=s.llm_routing_handoff_score,
            sticky_turns=s.llm_routing_sticky_turns,
            cooldown_turns=s.llm_routing_handoff_cooldown_turns,
            handoff_style=s.llm_routing_handoff_style if s.llm_routing_handoff_style in ("offer", "now") else "offer",
        )


HANDOFF_MODES = ("off", "shadow", "on")


def effective_handoff_mode(mode: str | None, agent_id: Any, allowed_agent_ids: Any) -> str:
    """The handoff mode really used for one agent. "on" applies only to agents on the allow list; any other agent is
    held at "shadow" (logged, never acted on). An unknown value means "off"."""
    if mode not in HANDOFF_MODES:
        return "off"
    if mode != "on":
        return mode
    if isinstance(allowed_agent_ids, str):
        allowed_agent_ids = allowed_agent_ids.split(",")
    allowed = {str(a).strip() for a in (allowed_agent_ids or []) if str(a).strip()}
    return "on" if str(agent_id) in allowed else "shadow"


@dataclass(frozen=True)
class Decision:
    action: Action
    signals: tuple[str, ...]
    score: int
    force_standard: bool  # the agent's own (bigger) model should answer this turn
    offer_reminder: bool = False
    turn: int = 0


class EscalationState:
    """Per-call memory of how the call is going. Not thread-safe: LiveKit runs a call on one event loop."""

    def __init__(
        self,
        config: EscalationConfig | None = None,
        *,
        handoff_mode: str = "off",
        has_transfer: bool = False,
    ) -> None:
        self.config = config or EscalationConfig()
        self.handoff_mode = handoff_mode if handoff_mode in HANDOFF_MODES else "off"
        self.has_transfer = has_transfer
        self.has_light_model = True  # RoutingLLM sets this to False when the family has no lighter model

        self.score = 0
        self.turns = 0
        self.sticky_remaining = 0
        self.standard_answers = 0  # turns the bigger model has answered since escalation
        self.struggles_on_standard = 0
        self.handoff_attempts = 0
        self.offer_pending_turns = 0
        self.cooldown = 0
        self.force_standard = False

        self._prev_user_tokens: list[str] = []
        self._pending_hedge = False
        self._pending_tool_failure = False
        self._interruptions = 0
        self.history: list[dict] = []

    # ---- observations from the live session ----------------------------------------------------

    def observe_agent_reply(self, text: str | None) -> None:
        """The agent just finished a reply. A hedge in it is counted when the caller's NEXT turn arrives, because the
        caller has already heard it and it cannot be taken back."""
        if text and is_hedge(text):
            self._pending_hedge = True

    def observe_tool_result(self, name: str | None, is_error: bool) -> None:
        if not is_error:
            return
        if name and name.startswith("transfer_to_"):
            self.note_transfer_failed()  # a failed transfer is not a sign the model struggled
            return
        self._pending_tool_failure = True

    def observe_interruption(self) -> None:
        self._interruptions += 1

    def note_transfer_failed(self) -> None:
        self.cooldown = max(self.cooldown, self.config.cooldown_turns)
        self.offer_pending_turns = 0

    @property
    def handoff_enabled(self) -> bool:
        return self.handoff_mode in ("shadow", "on") and self.has_transfer

    @property
    def bigger_model_has_answered(self) -> bool:
        if not self.has_light_model:
            return self.turns > 1  # already on the agent's own model: any earlier reply counts
        return self.standard_answers >= 1

    # ---- the decision ------------------------------------------------------------------------

    def on_user_turn(self, text: str, *, kb_empty: bool = False) -> Decision:
        cfg = self.config
        self.turns += 1
        was_sticky = self.sticky_remaining > 0
        if was_sticky:
            self.standard_answers += 1  # the previous turn was answered by the bigger model

        tokens = _content_tokens(text or "")
        filler = kb_gate.is_filler_turn(text)
        signals: list[str] = []
        if not filler and is_repeat(
            self._prev_user_tokens, tokens, min_tokens=cfg.repeat_min_tokens, overlap=cfg.repeat_overlap
        ):
            signals.append(SIG_REPEAT)
        if not filler and is_frustrated(text or ""):
            signals.append(SIG_FRUSTRATION)
        if self._pending_hedge:
            signals.append(SIG_HEDGE)
        if self._pending_tool_failure:
            signals.append(SIG_TOOL_FAILURE)
        if kb_empty:
            signals.append(SIG_KB_EMPTY)
        if self._interruptions >= cfg.interruptions_for_signal:
            signals.append(SIG_INTERRUPTIONS)
        human_request = (not filler) and asks_for_human(text or "")

        if not filler and tokens:
            self._prev_user_tokens = tokens
        self._pending_hedge = False
        self._pending_tool_failure = False
        self._interruptions = 0

        points = sum(cfg.weights.get(s, 0) for s in signals)
        if signals or human_request:
            self.score += points
        else:
            self.score = max(0, self.score - 1)
        struggling = any(cfg.weights.get(s, 0) >= STRUGGLE_MIN_WEIGHT for s in signals)
        if struggling and self.bigger_model_has_answered:
            self.struggles_on_standard += 1
        elif not struggling:
            self.struggles_on_standard = 0

        action = Action.STAY
        offer_reminder = False
        offer_was_pending = self.offer_pending_turns > 0

        if self.handoff_enabled:
            if human_request and self.cooldown == 0 and not offer_was_pending:
                action = Action.HANDOFF_NOW
            elif offer_was_pending:
                self.offer_pending_turns -= 1
                offer_reminder = True
                if self.offer_pending_turns == 0:
                    self.cooldown = cfg.cooldown_turns  # offer ignored or declined: do not offer again for a while
            elif self.cooldown > 0:
                self.cooldown -= 1
            elif (
                self.bigger_model_has_answered
                and self.handoff_attempts < cfg.max_handoff_attempts
                and (self.score >= cfg.handoff_score or self.struggles_on_standard >= 2)
            ):
                self.handoff_attempts += 1
                if cfg.handoff_style == "now":
                    action = Action.HANDOFF_NOW
                else:
                    action = Action.OFFER_HANDOFF
                    self.offer_pending_turns = cfg.offer_window_turns
        elif self.cooldown > 0:
            self.cooldown -= 1

        # The bigger model is (re)armed only by NEW evidence this turn (a signal), never by score left over from earlier.
        # An agent with no lighter model is always on its own model, so there is nothing to escalate to.
        armed = False
        new_evidence = bool(signals) or human_request
        if (
            self.has_light_model
            and action == Action.STAY
            and not offer_reminder
            and new_evidence
            and self.score >= cfg.escalate_score
        ):
            armed = True
            if not was_sticky:
                action = Action.ESCALATE_MODEL
            self.sticky_remaining = cfg.sticky_turns
        self.force_standard = (
            (not self.has_light_model) or was_sticky or armed or action in (Action.OFFER_HANDOFF, Action.HANDOFF_NOW)
        )
        if action in (Action.OFFER_HANDOFF, Action.HANDOFF_NOW) or offer_reminder:
            self.sticky_remaining = max(self.sticky_remaining, cfg.sticky_turns)
        if was_sticky and not armed and self.sticky_remaining > 0:
            self.sticky_remaining -= 1

        names = tuple(signals) + ((SIG_HUMAN_REQUEST,) if human_request else ())
        decision = Decision(
            action=action,
            signals=names,
            score=self.score,
            force_standard=self.force_standard,
            offer_reminder=offer_reminder,
            turn=self.turns,
        )
        self.history.append(
            {
                "turn": decision.turn,
                "t": time.monotonic(),
                "action": action.value,
                "signals": list(names),
                "score": self.score,
                "force_standard": self.force_standard,
                "handoff_mode": self.handoff_mode,
                "offer_reminder": offer_reminder,
            }
        )
        return decision


def log_line(agent_id: Any, mode: str, decision: Decision, handoff_mode: str) -> str:
    """One log line per caller turn. Names and numbers only, never the caller's words."""
    return (
        f"[agent={agent_id}] LIVEKIT_ESCALATION mode={mode} handoff_mode={handoff_mode} turn={decision.turn} "
        f"action={decision.action.value} signals={','.join(decision.signals) or '-'} score={decision.score} "
        f"force_standard={decision.force_standard} offer_reminder={decision.offer_reminder}"
    )


def summary_fragment(state: EscalationState) -> str:
    """Added to the per-call LIVEKIT_ROUTE_SUMMARY line."""
    counts = {a.value: 0 for a in Action}
    for item in state.history:
        counts[item["action"]] = counts.get(item["action"], 0) + 1
    return (
        f"esc_turns={len(state.history)} esc_escalate={counts['escalate_model']} esc_offer={counts['offer_handoff']} "
        f"esc_handoff_now={counts['handoff_now']} esc_max_score={max((h['score'] for h in state.history), default=0)}"
    )


def audit_events(state: EscalationState, call_t0: float, new_event_id) -> list[dict]:
    """The call's escalation history as events_log entries (the Calls tab timeline). No caller words."""
    out: list[dict] = []
    for item in state.history:
        out.append(
            {
                "id": new_event_id(),
                "type": "escalation",
                "lane": "events",
                "start": max(0.0, item["t"] - call_t0),
                "data": {k: v for k, v in item.items() if k != "t"},
            }
        )
    return out
