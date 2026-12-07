"""Blended model routing: one agent, several models of the SAME family, chosen per caller turn.

Why: a short "what are your timings?" does not need the same model as "I paid twice and want one refund
but the second card was different, what are my options?". The small model answers sooner and costs less; the
big one is kept for turns that need it. A thank-you needs no model at all.

Three tiers, decided by plain rules in under a millisecond (an LLM-based router would add 300 to 600 ms to every
turn, which defeats the purpose in a voice call):

  tier 0  a canned reply, no model: only a social greeting, thanks or goodbye, and only when the agent's last
          message was not a question. NEVER "yes", "no" or "okay": those answer the agent's own question
          ("Shall I book it?") and need the model.
  tier 1  the family's light model: a short, single-intent question or a short reply, no tool needed.
  tier 2  the agent's own model (what the dropdown says): everything else. When unsure, tier 2.

Modes, set per agent (Agent Studio > LLM): "off" (default, behaves exactly as before), "shadow" (every turn is
classified and LOGGED, but the agent's own model answers, so callers notice nothing), "on" (the decision is used).
`settings.llm_routing_enabled = False` forces every agent to "off" (kill switch).

How it plugs in: `RoutingLLM` is a normal LiveKit LLM. It hands each request to one of the models it holds, so
tools, the knowledge base hook and the primary/fallback adapter around it keep working unchanged. Per turn it logs
`LIVEKIT_ROUTE ...` so the real mix of turns (and what a switch would save) can be read from the worker log.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from dataclasses import dataclass
from typing import Any

from livekit.agents import llm as lk_llm
from livekit.agents.llm import ChatChunk, ChoiceDelta
from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS, NOT_GIVEN

from app.livekit import kb_gate

logger = logging.getLogger("livekit_model_router")

MODES = ("off", "shadow", "on")

TIER_CANNED = 0
TIER_LIGHT = 1
TIER_STANDARD = 2
TIER_NAMES = {TIER_CANNED: "canned", TIER_LIGHT: "light", TIER_STANDARD: "standard"}


# ---------------------------------------------------------------------------------------------
# Tier 0: social phrases. Only an EXACT match of the whole turn counts. Never yes / no / okay.
# Replies are short, neutral in gender, and in the caller's own language. Hindi and Bengali replies are
# [TO CONFIRM] with a native speaker before routing is turned "on" for those languages.
# ---------------------------------------------------------------------------------------------

_SOCIAL: dict[str, dict[str, list[str]]] = {
    "english": {
        "greeting": ["hello", "hi", "hey", "hello hello", "hi there", "hey there", "good morning", "good afternoon", "good evening"],
        "thanks": ["thanks", "thank you", "thankyou", "thanks a lot", "thank you so much", "thank you very much", "many thanks"],
        "bye": ["bye", "goodbye", "good bye", "bye bye", "see you", "see you later", "take care"],
    },
    "hindi": {
        "greeting": ["नमस्ते", "नमस्कार", "हेलो", "हैलो", "हलो", "namaste", "namaskar", "pranam"],
        "thanks": ["धन्यवाद", "शुक्रिया", "थैंक्स", "dhanyavad", "dhanyawad", "shukriya", "shukria"],
        "bye": ["अलविदा", "बाय", "alvida"],
    },
    "bengali": {
        "greeting": ["নমস্কার", "হ্যালো"],
        "thanks": ["ধন্যবাদ", "dhonnobad", "dhanyabad"],
        "bye": ["বাই", "বিদায়"],
    },
}

_REPLIES: dict[tuple[str, str], str] = {
    ("english", "greeting"): "Hello! How can I help you?",
    ("english", "thanks"): "You're welcome! Is there anything else I can help you with?",
    ("english", "bye"): "Thank you for your time. Goodbye!",
    # Devanagari input gets a Devanagari reply; romanised input gets a romanised one (the voice reads either).
    ("hindi", "greeting"): "नमस्ते! बताइए, मैं आपकी क्या मदद करूँ?",
    ("hindi", "thanks"): "आपका स्वागत है! क्या मैं और कुछ मदद कर सकूँ?",
    ("hindi", "bye"): "आपके समय के लिए धन्यवाद। नमस्ते!",
    ("hindi_roman", "greeting"): "Namaste! Bataiye, main aapki kya madad karoon?",
    ("hindi_roman", "thanks"): "Aapka swagat hai! Kya main aur kuch madad kar sakoon?",
    ("hindi_roman", "bye"): "Aapke samay ke liye dhanyavad. Namaste!",
    ("bengali", "greeting"): "নমস্কার! বলুন, আমি আপনাকে কীভাবে সাহায্য করতে পারি?",
    ("bengali", "thanks"): "আপনাকে স্বাগতম! আর কিছুতে সাহায্য করতে পারি?",
    ("bengali", "bye"): "আপনার সময়ের জন্য ধন্যবাদ। নমস্কার!",
    ("bengali_roman", "greeting"): "Nomoshkar! Bolun, ami apnake kibhabe sahajyo korte pari?",
    ("bengali_roman", "thanks"): "Apnake shagotom! Ar kichu te sahajyo korte pari?",
    ("bengali_roman", "bye"): "Apnar shomoyer jonno dhonnobad. Nomoshkar!",
}

_SOCIAL_INDEX: dict[str, tuple[str, str]] = {}
for _lang, _kinds in _SOCIAL.items():
    for _kind, _phrases in _kinds.items():
        for _phrase in _phrases:
            _SOCIAL_INDEX.setdefault(kb_gate.normalize(_phrase), (_lang, _kind))  # first language wins on a shared word


def canned_reply_for(text: str) -> tuple[str, str, str] | None:
    """(language, kind, reply) when the WHOLE turn is a social phrase, else None."""
    norm = kb_gate.normalize(text)
    found = _SOCIAL_INDEX.get(norm)
    if not found:
        return None
    lang, kind = found
    if lang in ("hindi", "bengali") and norm.isascii():
        lang_key = f"{lang}_roman"
    else:
        lang_key = lang
    reply = _REPLIES.get((lang_key, kind))
    return (lang, kind, reply) if reply else None


# ---------------------------------------------------------------------------------------------
# Tier 2 triggers. Any one of these sends the turn to the agent's own (bigger) model.
# ---------------------------------------------------------------------------------------------

# Romanised Hindi / Hinglish function words. An ASCII sentence containing one is "mixed language": the light model is
# not trusted with it until it has been tested per language.
_HINGLISH = frozenset(
    "kya hai hain nahi nahin mujhe mera meri mere aap aapka aapki aapke kaise kab kitna kitni kitne kyun kyon "
    "kahan kaun main hum tum tumhara wo woh yeh ye abhi chahiye chahta chahti batao bataiye bataye boliye "
    "karna karo kijiye kijiye kar sakta sakte sakti haan theek thik accha achha paisa paise rupaye lakh".split()
)

_COMPLEX_WORDS = frozenset(
    "compare comparison difference versus vs explain why calculate calculation total percentage percent "
    "interest emi however although unless otherwise detailed".split()
)
_COMPLEX_PHRASES = ("how come", "what if", "step by step", "in detail", "as well as", "and also", "but also")

_ESCALATION_WORDS = frozenset(
    "complaint complain complained angry upset manager supervisor escalate refund legal lawyer fraud scam cheated "
    "terrible worst unacceptable human representative".split()
)
_ESCALATION_PHRASES = ("not working", "real person", "speak to someone", "talk to someone", "talk to a person")

# Turns that ask the agent to DO something. Matter only when the agent has tools to do it with.
_ACTION_WORDS = frozenset(
    "book schedule reschedule cancel transfer connect call send email whatsapp pay payment order confirm update change "
    "register remind reserve".split()
)

_QUESTION_STARTERS = frozenset(
    "what when where who whom whose which how is are do does did can could will would should tell please may".split()
)


@dataclass(frozen=True)
class RouteDecision:
    tier: int
    reason: str
    words: int = 0
    canned: str | None = None


def _has_non_latin_letters(text: str) -> bool:
    return any(ch.isalpha() and not ch.isascii() for ch in text)


def classify_turn(
    user_text: str,
    *,
    last_agent_text: str | None = None,
    tools_offered: int = 0,
    light_max_words: int = 20,
) -> RouteDecision:
    """Decides the tier for one caller turn. Pure and fast. Unsure always means TIER_STANDARD."""
    text = (user_text or "").strip()
    if not text:
        return RouteDecision(TIER_STANDARD, "empty_turn")

    norm = kb_gate.normalize(text)
    tokens = norm.split()
    words = len(tokens)
    agent_asked = bool(last_agent_text) and any(q in (last_agent_text or "") for q in kb_gate._QUESTION_MARKS)

    # tier 0: a social phrase that does not answer a question the agent just asked
    if not agent_asked and not any(q in text for q in kb_gate._QUESTION_MARKS):
        social = canned_reply_for(text)
        if social:
            lang, kind, reply = social
            return RouteDecision(TIER_CANNED, f"social_{kind}_{lang}", words, canned=reply)

    # tier 2 triggers
    if _has_non_latin_letters(text):
        return RouteDecision(TIER_STANDARD, "non_latin_script", words)
    if any(t in _HINGLISH for t in tokens):
        return RouteDecision(TIER_STANDARD, "mixed_language", words)
    if words > light_max_words:
        return RouteDecision(TIER_STANDARD, "long_turn", words)
    if sum(text.count(q) for q in kb_gate._QUESTION_MARKS) > 1:
        return RouteDecision(TIER_STANDARD, "multi_question", words)
    if sum(ch.isdigit() for ch in text) >= 4:
        return RouteDecision(TIER_STANDARD, "numbers", words)
    padded = f" {norm} "
    if any(t in _ESCALATION_WORDS for t in tokens) or any(f" {p} " in padded for p in _ESCALATION_PHRASES):
        return RouteDecision(TIER_STANDARD, "escalation_or_complaint", words)
    if any(t in _COMPLEX_WORDS for t in tokens) or any(f" {p} " in padded for p in _COMPLEX_PHRASES) or " but " in padded:
        return RouteDecision(TIER_STANDARD, "complex_wording", words)
    if tools_offered:
        if any(t in _ACTION_WORDS for t in tokens):
            return RouteDecision(TIER_STANDARD, "tool_intent", words)
        if agent_asked and words <= 3:
            return RouteDecision(TIER_STANDARD, "confirmation_with_tools", words)

    # tier 1 needs positive evidence: a question, or a short reply
    is_question = any(q in text for q in kb_gate._QUESTION_MARKS) or (tokens and tokens[0] in _QUESTION_STARTERS)
    if is_question or words <= 3:
        return RouteDecision(TIER_LIGHT, "simple_turn", words)
    return RouteDecision(TIER_STANDARD, "unclear_intent", words)


# ---------------------------------------------------------------------------------------------
# Reading the turn out of LiveKit's chat context
# ---------------------------------------------------------------------------------------------


def _text_of(item: Any) -> str:
    return (getattr(item, "text_content", None) or "").strip()


def read_turn(chat_ctx: Any) -> tuple[str | None, str | None]:
    """(caller's text, the agent's previous message) when this request answers a fresh caller turn, else (None, None).

    System messages added after the caller's sentence (the knowledge base context, the bridge note) are skipped. If an
    assistant message or a tool call/result comes after the caller's turn, this request is NOT a fresh caller turn (a
    tool follow-up, or a reply the agent generated on its own), so it stays on the agent's own model."""
    items = list(getattr(chat_ctx, "items", []) or [])
    index = len(items) - 1
    while index >= 0:
        item = items[index]
        if getattr(item, "type", None) == "message" and getattr(item, "role", None) in ("system", "developer"):
            index -= 1
            continue
        break
    if index < 0:
        return None, None
    item = items[index]
    if getattr(item, "type", None) != "message" or getattr(item, "role", None) != "user":
        return None, None
    user_text = _text_of(item)
    agent_text: str | None = None
    for earlier in reversed(items[:index]):
        if getattr(earlier, "type", None) == "message" and getattr(earlier, "role", None) == "assistant":
            agent_text = _text_of(earlier)
            break
    return user_text, agent_text


# ---------------------------------------------------------------------------------------------
# The LLM wrapper
# ---------------------------------------------------------------------------------------------


def find_router(llm: Any) -> "RoutingLLM | None":
    """The RoutingLLM inside a session's LLM (it may sit inside LiveKit's FallbackAdapter), or None."""
    if isinstance(llm, RoutingLLM):
        return llm
    for inner in getattr(llm, "_llm_instances", None) or []:
        found = find_router(inner)
        if found is not None:
            return found
    return None


def summary_line(call_id: Any, router: "RoutingLLM") -> str | None:
    """One log line per call: how many turns went to each tier, and how many were really served that way."""
    if not router.decisions:
        return None
    tiers = {name: 0 for name in TIER_NAMES.values()}
    served = {"canned": 0, "light": 0, "standard": 0}
    for decision in router.decisions:
        tiers[decision["tier"]] += 1
        served[decision["served"]] += 1
    return (
        f"[call={call_id}] LIVEKIT_ROUTE_SUMMARY mode={router._mode} turns={len(router.decisions)} "
        f"would_canned={tiers['canned']} would_light={tiers['light']} would_standard={tiers['standard']} "
        f"served_canned={served['canned']} served_light={served['light']} served_standard={served['standard']}"
    )


def audit_events(router: "RoutingLLM", call_t0: float, new_event_id) -> list[dict]:
    """The call's per-turn routing decisions as events_log entries (the Calls tab timeline). Tier, reason and which
    model class served the turn. No caller words."""
    out: list[dict] = []
    for item in router.decisions:
        out.append(
            {
                "id": new_event_id(),
                "type": "routing_decision",
                "lane": "events",
                "start": max(0.0, item.get("t", call_t0) - call_t0),
                "data": {k: v for k, v in item.items() if k != "t"},
            }
        )
    return out


class _CannedStream(lk_llm.LLMStream):
    """Streams one fixed reply, as if a model had written it. No network call."""

    def __init__(self, llm: lk_llm.LLM, *, text: str, chat_ctx, tools, conn_options) -> None:
        super().__init__(llm, chat_ctx=chat_ctx, tools=tools, conn_options=conn_options)
        self._text = text

    async def _run(self) -> None:
        self._event_ch.send_nowait(
            ChatChunk(id=f"canned-{uuid.uuid4().hex[:12]}", delta=ChoiceDelta(role="assistant", content=self._text))
        )


class RoutingLLM(lk_llm.LLM):
    """Holds the agent's own model (`standard`) and, optionally, a `light` model of the same family.

    `mode` is "shadow" or "on" ("off" is handled by not building this class at all). `light` may be None (the family
    has no lighter model configured): turns are still classified and logged, and the standard model serves them all."""

    def __init__(
        self,
        *,
        standard: lk_llm.LLM,
        light: lk_llm.LLM | None,
        mode: str,
        agent_id: Any = None,
        tools_offered: int = 0,
        light_max_words: int = 20,
        escalation: Any = None,
    ) -> None:
        super().__init__()
        if mode not in ("shadow", "on"):
            raise ValueError(f"RoutingLLM mode must be 'shadow' or 'on', got {mode!r}")
        self._standard = standard
        self._light = light
        # The call's EscalationState (app/livekit/escalation.py), or None. Phase 2 only READS it, to log what it would
        # force; it does not change which model serves a turn.
        self._escalation = escalation
        if escalation is not None:
            escalation.has_light_model = light is not None
        self._mode = mode
        self._agent_id = agent_id
        self._tools_offered = tools_offered
        self._light_max_words = light_max_words
        self._active: lk_llm.LLM = standard
        self.decisions: list[dict] = []  # one entry per classified turn, for the call's audit trail
        for leaf in self._leaves():
            leaf.on("metrics_collected", self._forward_metrics)
            leaf.on("error", self._forward_error)

    def _leaves(self) -> list[lk_llm.LLM]:
        return [self._standard] + ([self._light] if self._light is not None else [])

    # a leaf's metrics and errors are emitted on the leaf; the session listens on THIS object
    def _forward_metrics(self, *args: Any, **kwargs: Any) -> None:
        self.emit("metrics_collected", *args, **kwargs)

    def _forward_error(self, *args: Any, **kwargs: Any) -> None:
        self.emit("error", *args, **kwargs)

    @property
    def model(self) -> str:
        return self._active.model

    @property
    def provider(self) -> str:
        return self._active.provider

    @property
    def metrics_metadata(self):
        return self._active.metrics_metadata

    def prewarm(self, *, loop: asyncio.AbstractEventLoop | None = None) -> None:
        for leaf in self._leaves():
            leaf.prewarm(loop=loop)

    async def aclose(self) -> None:
        for leaf in self._leaves():
            leaf.off("metrics_collected", self._forward_metrics)
            leaf.off("error", self._forward_error)
        await super().aclose()

    def chat(
        self,
        *,
        chat_ctx,
        tools=None,
        conn_options=DEFAULT_API_CONNECT_OPTIONS,
        parallel_tool_calls=NOT_GIVEN,
        tool_choice=NOT_GIVEN,
        extra_kwargs=NOT_GIVEN,
    ) -> lk_llm.LLMStream:
        user_text, agent_text = read_turn(chat_ctx)
        if user_text is None:
            decision = RouteDecision(TIER_STANDARD, "not_a_caller_turn")
        else:
            decision = classify_turn(
                user_text,
                last_agent_text=agent_text,
                tools_offered=self._tools_offered or len(tools or []),
                light_max_words=self._light_max_words,
            )

        target = self._standard
        served = "standard"
        if self._mode == "on":
            if decision.tier == TIER_CANNED and decision.canned:
                served = "canned"
            elif decision.tier == TIER_LIGHT and self._light is not None:
                target = self._light
                served = "light"

        esc_force = bool(getattr(self._escalation, "force_standard", False)) and user_text is not None
        self.decisions.append(
            {
                "tier": TIER_NAMES[decision.tier], "reason": decision.reason, "served": served, "mode": self._mode,
                "esc_force": esc_force, "t": time.monotonic(),
            }
        )
        logger.info(
            "[agent=%s] LIVEKIT_ROUTE mode=%s tier=%s reason=%s served=%s words=%d model=%s light=%s esc_force=%s",
            self._agent_id, self._mode, TIER_NAMES[decision.tier], decision.reason, served, decision.words,
            (target.model if served != "canned" else "-"), (self._light.model if self._light is not None else "none"),
            esc_force,
        )

        if served == "canned":
            return _CannedStream(self, text=decision.canned or "", chat_ctx=chat_ctx, tools=tools or [], conn_options=conn_options)
        self._active = target
        return target.chat(
            chat_ctx=chat_ctx,
            tools=tools,
            conn_options=conn_options,
            parallel_tool_calls=parallel_tool_calls,
            tool_choice=tool_choice,
            extra_kwargs=extra_kwargs,
        )
