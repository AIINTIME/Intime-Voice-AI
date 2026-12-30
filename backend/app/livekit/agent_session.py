"""Builds a LiveKit AgentSession from an Agent DB row — the "livekit" engine's equivalent of
app/services/conversation_turn.py's handle_turn(), reusing the same provider_mapping.py-built
plugin instances and the same shared KB retrieval function every other part of this platform uses.

Every class/method used here (Agent, AgentSession, ChatContext.add_message, the
on_user_turn_completed hook, inference.TurnDetector) was confirmed via introspection of the real,
installed `livekit-agents` 1.8.2 package before being written — not assumed from memory or docs,
since this API has changed release to release (the older `livekit.plugins.turn_detector` module is
already deprecated in favor of `livekit.agents.inference.TurnDetector`, confirmed directly).
"""

import asyncio
import contextlib
import functools
import json
import logging
import re
import time
import uuid
from datetime import datetime, timezone

from livekit import agents, api as lk_api, rtc
from livekit.agents import inference
from livekit.agents import mcp as lk_mcp
from livekit.agents.voice import background_audio as bg_audio
from livekit.plugins import silero
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.tenant_guard import bind_session
from app.guard import events as guard_events, output_guard
from app.guard import tools as guard_tools
from app.guard.state import GuardState, effective_guard_mode
from app.livekit import escalation as escalation_mod
from app.dynamics import flags as dyn_flags, session_hooks as dyn_hooks
from app.dynamics.controller import build_dynamics
from app.dynamics.lexicon import make_lexicon_transform
from app.livekit import expressive, kb_gate, provider_mapping, thinking_phrases, tts_normalizer
from app.livekit.call_usage_log import CallUsageLog
from app.livekit.turn_latency import TurnLatency
from app.livekit.llm_cache_stats import LlmCacheStats
from app.models.agent import Agent as AgentModel
from app.models.call import Call as CallModel
from app.models.contact import Contact as ContactModel
from app.models.knowledge import KnowledgeBase
from app.models.tool import Tool as ToolModel
from app.schemas.call_transfer import CallTransfer
from app import kbcache
from app.services import kb_retrieval, livekit_dispatch, structured_retrieval
from app.services.llm_resolver import LLMResolveError, resolve_llm
from app.services.speech_resolver import SpeechResolveError, resolve_stt, resolve_tts
from app.livekit.bridge import (
    ANSWER,
    CHECK_IN,
    HUSH,
    IGNORE,
    RESUME,
    BridgeState,
    decide as bridge_decide,
    detect_command,
    wake_words,
)
from app.livekit.human_listener import HumanWakeListener
from app.services import call_context, clock, tool_names
from app.services.prompt_context import FALLBACK_REPLY, apply_known_context_vars, live_collection_ids
from app.services.tool_webhook import call_tool_webhook

logger = logging.getLogger("livekit_agent_session")

KB_MAX_CHUNKS_IN_PROMPT = 5


def _apply_guardrails(system_prompt: str, agent: AgentModel) -> str:
    if agent.guardrails:
        return f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    return system_prompt


# No LLM or TTS provider wired in provider_mapping.py exposes a "formality"/"assertiveness"/
# "verbosity" API parameter (confirmed via that file's own inspect.signature audit) — these are
# not real knobs on any vendor's SDK, only prompt-level coaching. Each level below is a fixed,
# deterministic sentence, not LLM-generated, so the mapping stays reviewable and testable.
DELIVERY_STYLE_INSTRUCTIONS: dict[str, dict[str, str]] = {
    "formality_level": {
        "low": "Speak casually — contractions and everyday words are fine, like talking to a friend.",
        "medium": "Speak politely and professionally, as you normally would.",
        "high": "Speak formally at all times — address the caller as Sir/Madam, avoid slang and contractions.",
    },
    "assertiveness_level": {
        "low": "Be gentle and accommodating — let the caller lead the pace of the conversation.",
        "medium": "Be clear and confident, as you normally would.",
        "high": "Be firm and direct — state what's needed plainly and keep the conversation on track.",
    },
    "verbosity_level": {
        "low": "Keep every response to one short sentence whenever possible.",
        "medium": "Keep responses reasonably concise, as you normally would.",
        "high": "Feel free to elaborate and add helpful detail in your responses.",
    },
}


KB_INSTRUCTIONS_MAX_CHARS_EACH = 1500
KB_INSTRUCTIONS_MAX_CHARS_TOTAL = 4000


def _apply_kb_instructions(system_prompt: str, agent: AgentModel, kb_collection_ids) -> str:
    """Adds the Tool description of each attached, enabled Knowledge Base (Agent Studio, Knowledge Base Tools card) to the
    agent's instructions, word for word, so the model knows what the knowledge base holds and how to treat the passages it
    is given. It does NOT change when the knowledge base is searched: the worker still searches on its own each turn
    (`_ground_turn`). An entry is used only when it is enabled, its collection is attached to this call and its description is
    not empty. Never raises: a bad `kb_tools` value leaves the prompt unchanged."""
    try:
        entries = agent.kb_tools
        if not isinstance(entries, list) or not entries:
            return system_prompt
        attached = {str(c) for c in (kb_collection_ids or [])}
        parts: list[str] = []
        total = 0
        for entry in entries:
            if not isinstance(entry, dict) or entry.get("enabled") is False:
                continue
            if str(entry.get("collectionId") or "") not in attached:
                continue
            text = entry.get("toolDescription")
            text = text.strip() if isinstance(text, str) else ""
            if not text:
                continue
            text = text[:KB_INSTRUCTIONS_MAX_CHARS_EACH]
            if total + len(text) > KB_INSTRUCTIONS_MAX_CHARS_TOTAL:
                text = text[: max(0, KB_INSTRUCTIONS_MAX_CHARS_TOTAL - total)]
            if not text:
                break
            parts.append(text)
            total += len(text)
        if not parts:
            return system_prompt
        logger.info("[agent=%s] LIVEKIT_KB_INSTRUCTIONS collections=%d chars=%d", getattr(agent, "id", "?"), len(parts), total)
        header = (
            "KNOWLEDGE BASE. It is searched for you on each caller turn; matching passages arrive in the message "
            '"Relevant knowledge base context". Follow this description of what it holds:'
        )
        return f"{system_prompt}\n\n{header}\n" + "\n\n".join(parts)
    except Exception:
        logger.exception("[agent=%s] LIVEKIT_KB_INSTRUCTIONS_FAILED", getattr(agent, "id", "?"))
        return system_prompt


def _apply_delivery_style(system_prompt: str, agent: AgentModel) -> str:
    lines = []
    for field, levels in DELIVERY_STYLE_INSTRUCTIONS.items():
        level = getattr(agent, field, None) or "medium"
        # "medium" is each dimension's normal/default behavior — no sentence needed, keeps the
        # prompt unchanged for every agent that hasn't deliberately set a non-default level.
        if level == "medium":
            continue
        sentence = levels.get(level)
        if sentence:
            lines.append(sentence)
    if not lines:
        return system_prompt
    return f"{system_prompt}\n\nDelivery style (follow these instructions): " + " ".join(lines)


# Fixed, reviewable "speak like a phone counsellor" block (PRD §3.45), same pattern as Delivery
# Style: deterministic text appended to the system prompt, not LLM-generated. Appended AFTER
# Delivery Style so a deliberate Verbosity low/high still wins on length. Off unless the agent's
# `spoken_style_enabled` is true.
SPOKEN_STYLE_BLOCK = (
    "Speak like a phone counsellor, not a document.\n"
    "- Use 1-2 short sentences per turn. One idea and at most one question at a time.\n"
    "- Start with a brief natural acknowledgement, then answer.\n"
    "- Never read out more than 2 items; offer to continue instead.\n"
    "- Match the caller's language mix. Do not be more formal than the caller.\n"
    "- Use no markdown, bullet points, symbols or emoji. Write numbers and amounts normally; they are "
    "converted for speech separately.\n"
    "- If you are unsure what the caller meant, ask one short clarifying question instead of guessing."
)


def _apply_spoken_style(system_prompt: str, agent: AgentModel) -> str:
    if not getattr(agent, "spoken_style_enabled", False):
        return system_prompt
    block = SPOKEN_STYLE_BLOCK
    gender = (getattr(agent, "gender", None) or "").strip()
    if gender:
        block += (
            f"\n- You are {gender}: use your own gender in verb forms (Hindi, Bangla, Marathi) "
            "and when you refer to yourself."
        )
    return f"{system_prompt}\n\nSpoken style (follow these instructions):\n{block}"


@functools.lru_cache(maxsize=256)
def _cached_kb_search_texts(
    query: str, top_k: int, collection_ids: tuple[uuid.UUID, ...], tenant_id: uuid.UUID | None = None
) -> tuple[str, ...]:
    """Exact-text KB cache — safe by construction: a cache miss (any query not seen verbatim
    before) always falls through to the real Pinecone search below, so a different question can
    never be answered from a stale/wrong cache entry. Only helps when the exact same question
    text recurs; for a personalized, dynamic conversation most real questions won't repeat
    verbatim, so this is a real but narrow latency shave, not a fix for the dominant per-turn
    cost (see agent_session.py's on_user_turn_completed docstring history for what those were).

    Keyed on (query, top_k, collection_ids) — collection_ids is part of the cache key (not just
    the query text) because each collection is its own Pinecone namespace: the identical query
    asked against two different agents with two different attached collections must never be
    served the same cached answer, or one collection's content would silently leak into another's
    conversation through the cache. Each collection is searched in its own namespace and merged
    by score, same approach as prompt_context.py::retrieve_kb_context.

    `tenant_id` is part of the cache key too: a tenant that chose its own Pinecone index (Settings > Database
    Setup) is searched there, and its answers must never be served from, or into, another tenant's entry.
    Thread-safe: functools.lru_cache serializes concurrent access internally, and this is called
    via asyncio.to_thread, possibly from more than one in-flight call at once."""
    return tuple(r["text"] for r in _kb_search_results(query, top_k, collection_ids, tenant_id) if r.get("text"))


def _kb_search_results(
    query: str, top_k: int, collection_ids: tuple[uuid.UUID, ...], tenant_id: uuid.UUID | None = None
) -> list[dict]:
    """The real search, no cache: every collection in its own namespace, merged by score, best `top_k` first. Blocking (run in a
    thread). Shared by the old lru_cache above and by the shared cache (app/kbcache/), which wraps it as its `fetch`."""
    results: list[dict] = []
    for collection_id in collection_ids:
        results.extend(kb_retrieval.search_collection(None, collection_id, query, top_k, tenant_id=tenant_id))
    results.sort(key=lambda r: r.get("score", 0), reverse=True)
    return results[:top_k]


class OmniBoundAgent(agents.Agent):
    """A LiveKit Agent whose one addition over the plain base class is Knowledge Base grounding:
    on every completed caller turn, search each of this agent's attached KB collections (each its
    own Pinecone namespace, see app/services/kb_retrieval.py::search_collection) and inject
    whatever comes back as a system message before the LLM runs.

    `kb_collection_ids` is resolved exactly ONCE, by the caller (see build_agent/worker.py), not
    on every turn — for an agent with no KB attached, on_user_turn_completed is a true no-op
    instead of unconditionally paying for a real OpenAI-embedding + Pinecone round-trip on every
    single turn.

    When a KB IS attached, the search still runs via asyncio.to_thread — LiveKit's entire voice
    pipeline (listening, interruption detection, streaming the reply) runs on one single-threaded
    event loop; a blocking network call made directly inside this async hook (as the earlier
    version of this file did, unconditionally) freezes that whole loop for the duration of the
    call — audio processing and barge-in detection included, not just this one turn's reply."""

    def __init__(
        self,
        *,
        instructions: str,
        agent_row: AgentModel,
        kb_collection_ids: list[uuid.UUID],
        bridge: BridgeState | None = None,
        escalation: escalation_mod.EscalationState | None = None,
        guard: GuardState | None = None,
        dynamics=None,
        **kwargs,
    ):
        super().__init__(instructions=instructions, **kwargs)
        self._agent_row = agent_row
        # H17 conversation dynamics (app/dynamics/): None when every behaviour is off for this process. call_audio is the H12
        # audio cache handle, set by the worker after the agent is built (None when the cache is off).
        self.dynamics = dynamics
        self.call_audio = None
        try:
            base_rate = float(getattr(agent_row, "tts_speaking_rate", 1.0) or 1.0)
        except (TypeError, ValueError):
            base_rate = 1.0
        self._rate_applier = dyn_hooks.RateApplier(base_rate=base_rate)
        self._detach_dynamics = None
        # H19 tool guard and price guard state (app/guard/); None when guard_mode is "off" for this agent.
        self.guard = guard
        # Struggle-signal state for blended routing (app/livekit/escalation.py); None when routing is "off" for this agent.
        # Phase 2: shadow only. Every caller turn is scored and logged; nothing is injected and no model is forced.
        self.escalation = escalation
        # Shared with the transfer tool (which activates it) and the caller-silence watchdog (which pauses while active).
        self.bridge = bridge if bridge is not None else BridgeState()
        self._wake_words = wake_words(getattr(agent_row, "name", None))
        self._kb_collection_ids = tuple(kb_collection_ids)
        # Shared KB search cache (app/kbcache/): this call's own memory and its counters. Unused while the cache is switched off,
        # except that the counters still time every search (LIVEKIT_KB_SEARCH) so there is a baseline.
        self._kb_call_cache = kbcache.CallCache()
        self._kb_stats = kbcache.metrics.KbCacheStats()
        self._thinking_counter = 0
        self._spec_task: asyncio.Future | None = None
        self._spec_norm: str | None = None
        self._spec_debounce: asyncio.Task | None = None

    # ---- speculative KB retrieval (PRD §3.46) ------------------------------------------------
    # LiveKit emits interim transcripts while the caller is still talking
    # (`user_input_transcribed`, is_final=False — verified in livekit-agents 1.8.2). Once a
    # transcript of >= KB_SPECULATIVE_MIN_WORDS words has been stable for KB_SPECULATIVE_DEBOUNCE_MS
    # we start the KB search in the background, hiding most of it inside the endpointing wait. At
    # end-of-turn the result is reused ONLY if the final text normalizes equal to the speculated
    # text; otherwise it is discarded and the search runs as before. The cache key still carries
    # collection_ids (via _cached_kb_search_texts), so no collection can leak into another.

    async def on_enter(self) -> None:
        try:
            self.session.on("user_input_transcribed", self._on_user_input_transcribed)
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_KB_SPECULATIVE_ATTACH_FAILED — speculation disabled", self._agent_row.id)
        if getattr(self, "dynamics", None) is not None:
            try:
                self._detach_dynamics = dyn_hooks.attach_listeners(self.session, self.dynamics)
            except Exception:
                logger.exception("[agent=%s] LIVEKIT_DYNAMICS_ATTACH_FAILED — dynamics disabled for this call", self._agent_row.id)

    async def on_exit(self) -> None:
        if getattr(self, "_detach_dynamics", None) is not None:
            with contextlib.suppress(Exception):
                self._detach_dynamics()
        self._cancel_speculation()
        with contextlib.suppress(Exception):
            self.session.off("user_input_transcribed", self._on_user_input_transcribed)

    async def _legacy_kb_search(self, query: str, tenant_id, collection_ids) -> tuple[str, ...]:
        """The search as it always was (per process lru_cache), timed so the log has a baseline."""
        t0 = time.perf_counter()
        texts = await asyncio.to_thread(_cached_kb_search_texts, query, KB_MAX_CHUNKS_IN_PROMPT, collection_ids, tenant_id)
        self._kb_stats.record(
            qhash=kbcache.keys.query_hash(query), source="legacy", ms=(time.perf_counter() - t0) * 1000, chunks=len(texts), result="ok" if texts else "empty"
        )
        return texts

    async def _run_kb_search(self, query: str, tenant_id) -> tuple[str, ...]:
        """self._kb_collection_ids, re-checked against the recycle bin first when
        settings.kb_mid_call_revalidation_enabled is on (off by default — see app/config.py), then searched."""
        collection_ids = self._kb_collection_ids
        if settings.kb_structured_enabled and kb_retrieval.parse_structured_request(query) is not None:
            # Structured JSON keeps its punctuation, types and operators. The
            # semantic cache normalises those away, so bypass both cache tiers.
            def exact_query():
                with SessionLocal() as db:
                    bind_session(db, tenant_id)
                    return kb_retrieval.search_request(db, list(collection_ids), tenant_id, query)
            rows = await asyncio.to_thread(exact_query)
            return tuple(f"Structured record {i + 1}: {row['text']}" for i, row in enumerate(rows)) or ("No matching structured record.",)
        if settings.kb_mid_call_revalidation_enabled and collection_ids:
            collection_ids = await asyncio.to_thread(live_collection_ids, collection_ids, getattr(self, "_call_id", None))
            if len(collection_ids) != len(self._kb_collection_ids):
                logger.info(
                    "[agent=%s] LIVEKIT_KB_COLLECTION_RECYCLED active=%d was=%d",
                    getattr(self._agent_row, "id", "?"), len(collection_ids), len(self._kb_collection_ids),
                )
        identifier = kb_retrieval.identifier_candidate(query)
        if identifier:
            exact = await asyncio.to_thread(kb_retrieval.exact_identifier_context, identifier, collection_ids, tenant_id)
            if exact:
                return (exact,)
        if kbcache.active():
            return await kbcache.search_texts(
                query=query,
                top_k=KB_MAX_CHUNKS_IN_PROMPT,
                collection_ids=collection_ids,
                tenant_id=tenant_id,
                agent_id=getattr(self._agent_row, "id", None),
                fetch=_kb_search_results,
                state=self._kb_call_cache,
                stats=self._kb_stats,
            )
        return await self._legacy_kb_search(query, tenant_id, collection_ids)

    def _kb_search_task(self, query: str) -> "asyncio.Future[tuple[str, ...]]":
        tenant_id = getattr(self._agent_row, "tenant_id", None)
        task = asyncio.ensure_future(self._run_kb_search(query, tenant_id))
        # Retrieve the exception of a task nobody awaits (a discarded speculation), so asyncio
        # never logs "exception was never retrieved".
        task.add_done_callback(lambda t: t.cancelled() or t.exception())
        return task

    def _cancel_speculation(self) -> None:
        for task in (self._spec_debounce, self._spec_task):
            if task is not None and not task.done():
                task.cancel()
        self._spec_debounce = None
        self._spec_task = None
        self._spec_norm = None

    def _on_user_input_transcribed(self, ev) -> None:
        """Sync event callback — must never raise."""
        try:
            if not (settings.kb_speculative_enabled and self._kb_collection_ids):
                return
            text = getattr(ev, "transcript", "") or ""
            if settings.kb_structured_enabled and (text.lstrip().startswith("{") or kb_retrieval.identifier_candidate(text)):
                return  # Run exact lookups against the final transcript.
            norm = kb_gate.normalize(text)
            if norm == self._spec_norm and self._spec_task is not None:
                return  # already searching for exactly this text
            if self._spec_debounce is not None and not self._spec_debounce.done():
                self._spec_debounce.cancel()
            if len(norm.split()) < settings.kb_speculative_min_words or kb_gate.is_filler_turn(text):
                return
            self._spec_debounce = asyncio.get_running_loop().create_task(self._speculate_after_debounce(text, norm))
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_KB_SPECULATIVE_EVENT_FAILED", self._agent_row.id)

    async def _speculate_after_debounce(self, text: str, norm: str) -> None:
        try:
            await asyncio.sleep(settings.kb_speculative_debounce_ms / 1000)
            if self._spec_task is not None and not self._spec_task.done():
                self._spec_task.cancel()  # one search in flight per call: the stale one goes
            self._spec_norm = norm
            self._spec_task = self._kb_search_task(text)
            logger.info("[agent=%s] LIVEKIT_KB_SPECULATIVE_STARTED %r", self._agent_row.id, text[:60])
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_KB_SPECULATIVE_START_FAILED", self._agent_row.id)

    def _take_speculation(self, query: str) -> "asyncio.Future[tuple[str, ...]] | None":
        """The speculative search for exactly this final text, or None. Never returns a result
        for different text; a failed/cancelled speculation is discarded."""
        if self._spec_debounce is not None and not self._spec_debounce.done():
            self._spec_debounce.cancel()
        self._spec_debounce = None
        task, norm = self._spec_task, self._spec_norm
        self._spec_task = None
        self._spec_norm = None
        if task is None:
            return None
        if norm == kb_gate.normalize(query) and not (task.done() and (task.cancelled() or task.exception())):
            logger.info("[agent=%s] LIVEKIT_KB_SPECULATIVE_REUSED done=%s", self._agent_row.id, task.done())
            return task
        if not task.done():
            task.cancel()
        logger.info("[agent=%s] LIVEKIT_KB_SPECULATIVE_DISCARDED", self._agent_row.id)
        return None

    async def _search_kb(self, query: str) -> tuple[str, ...]:
        """The KB search (reusing a matching speculative one), plus the optional "thinking phrase".

        If the agent has Thinking phrases on and the search is still running after
        `thinking_phrase_delay_s`, a short filler is spoken. A search that finishes sooner (or a
        reused speculative one that is already done) plays nothing. Ordering is safe by
        construction: this hook runs BEFORE LiveKit schedules the LLM reply
        (agent_activity._user_turn_completed_task), so the filler is queued first, plays in full,
        and the real answer is queued behind it — the answer never cuts the filler off. Only the
        caller speaking can interrupt it (allow_interruptions=True).

        The overall bound is KB_TIMEOUT_S measured from now, whether the search is fresh or a
        reused speculative one, so speculation can never make a turn slower than before."""
        loop = asyncio.get_running_loop()
        deadline = loop.time() + settings.kb_timeout_s
        if settings.kb_structured_enabled and (query.lstrip().startswith("{") or kb_retrieval.identifier_candidate(query)):
            self._cancel_speculation()
            search = self._kb_search_task(query)
        else:
            search = self._take_speculation(query) or self._kb_search_task(query)
        # H17 fillers: only when a span is really running and has already run past the minimum (700 ms), so the wait is evidence
        # that it is slow. The older delay still applies when it is longer. Off: exactly the old behaviour.
        controller = getattr(self, "dynamics", None)
        dyn = controller if (controller is not None and dyn_flags.behaviour_enabled("fillers")) else None
        delay = settings.thinking_phrase_delay_s
        if dyn is not None:
            delay = max(delay, dyn.cfg.filler_min_expected_ms / 1000.0 + 0.001)
        try:
            if getattr(self._agent_row, "thinking_phrases_enabled", False) and not search.done():
                done, _ = await asyncio.wait({search}, timeout=delay)
                if not done:
                    if dyn is not None:
                        await self._say_filler_dynamic(dyn, delay * 1000.0)
                    else:
                        self._say_thinking_phrase()
            return await asyncio.wait_for(asyncio.shield(search), timeout=max(0.0, deadline - loop.time()))
        finally:
            if dyn is not None:
                dyn.on_tool_span_end()
            if not search.done():
                search.cancel()

    async def _say_filler_dynamic(self, dyn, expected_ms: float) -> None:
        """H17 filler for a search that is really running: the caller's language, a cached clip when there is one, else the same
        live line as before. Never raises, and the line stays out of the model's chat history."""
        try:
            phrase = dyn.on_tool_span_start(expected_ms)
            if not phrase:
                return
            if not await dyn_hooks.play_cached_line(self.session, getattr(self, "call_audio", None), phrase, dyn.state.language):
                self.session.say(phrase, allow_interruptions=True, add_to_chat_ctx=False)
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_DYNAMICS_FILLER_FAILED", getattr(self._agent_row, "id", "?"))

    def _say_thinking_phrase(self) -> None:
        """Speak one filler. Never raises — a failed filler must not break the caller's turn."""
        row = self._agent_row
        try:
            language = thinking_phrases.resolve_language(
                getattr(row, "primary_language", None),
                getattr(row, "languages", None),
                getattr(row, "stt_language", None),
            )
            phrase = thinking_phrases.pick_phrase(
                language,
                getattr(row, "formality_level", None),
                getattr(row, "verbosity_level", None),
                getattr(row, "thinking_phrases_custom", None),
                self._thinking_counter,
            )
            if not phrase:
                return
            self._thinking_counter += 1
            # add_to_chat_ctx=False: the LLM must not see its own filler as something it said.
            self.session.say(phrase, allow_interruptions=True, add_to_chat_ctx=False)
            logger.info("[agent=%s] LIVEKIT_THINKING_PHRASE lang=%s %r", row.id, language, phrase)
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_THINKING_PHRASE_FAILED", getattr(row, "id", "?"))

    async def on_user_turn_completed(self, turn_ctx: agents.llm.ChatContext, new_message: agents.llm.ChatMessage) -> None:
        # _ground_turn has several early returns (no KB, empty query, filler, timeout), so the escalation step is
        # a separate call after it and runs on every one of those paths. A StopResponse raised for a bridged turn
        # skips it on purpose: a human is on the call and the caller is not talking to the AI.
        self._observe_guard_turn(new_message)
        await self._apply_dynamics(turn_ctx, new_message)
        kb_searched_empty = await self._ground_turn(turn_ctx, new_message)
        self._observe_escalation(new_message, kb_searched_empty)

    async def _apply_dynamics(self, turn_ctx: agents.llm.ChatContext, new_message: agents.llm.ChatMessage) -> None:
        """H17: acts on the controller's decision for this caller turn. A barge-in that was only "wait" / "please listen" gets a short
        "please go ahead" line (a cached clip of the agent's own voice, live TTS only if the clip is missing) and no model reply. An ack
        plays first (a cached clip, never live TTS), a listening word that stopped the agent adds a one-turn "carry on" instruction, the
        speaking rate may change. Skipped while a human is bridged in. Never raises: a failure here must not cost the caller their
        reply (the StopResponse is raised outside the try on purpose)."""
        dyn = getattr(self, "dynamics", None)
        if dyn is None or self.bridge.active:
            return
        stop_reply = False
        try:
            decision = dyn.on_user_turn_completed(new_message.text_content or "")
            if decision.add_instruction:
                turn_ctx.add_message(role="system", content=decision.add_instruction)
            if decision.speaking_rate is not None:
                self._rate_applier.apply(self.tts, decision.speaking_rate)
            if decision.interrupt_line:
                if not await dyn_hooks.play_cached_line(self.session, getattr(self, "call_audio", None), decision.interrupt_line, dyn.state.language):
                    self.session.say(decision.interrupt_line, allow_interruptions=True, add_to_chat_ctx=False)
                stop_reply = True
            elif decision.ack_text:
                await dyn_hooks.play_cached_line(self.session, getattr(self, "call_audio", None), decision.ack_text, dyn.state.language)
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_DYNAMICS_TURN_FAILED", getattr(self._agent_row, "id", "?"))
        if stop_reply:
            raise agents.llm.StopResponse()

    def _observe_guard_turn(self, new_message: agents.llm.ChatMessage) -> None:
        """H19: a clean yes to the pending action confirms it for this turn only, and last turn's KB evidence is forgotten.
        While a human is bridged in, the caller is not talking to the AI, so nothing said now can confirm anything.
        Never raises."""
        guard = getattr(self, "guard", None)
        if guard is None:
            return
        try:
            heard = "" if self.bridge.active else (new_message.text_content or "")
            guard.on_user_turn(heard)
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_GUARD_TURN_FAILED", getattr(self._agent_row, "id", "?"))

    def _default_llm_node(self, chat_ctx, tools, model_settings):
        return agents.Agent.default.llm_node(self, chat_ctx, tools, model_settings)

    async def llm_node(self, chat_ctx, tools, model_settings):
        """H19 price guard: the model's raw reply is checked one sentence at a time before any text reaches the voice (see
        app/guard/output_guard.py). Shadow mode passes everything through and only logs. With no guard this is the default
        node, unchanged. Tool-call chunks always pass straight through."""
        guard = getattr(self, "guard", None)
        if guard is None or guard.mode == "off":
            async for item in self._default_llm_node(chat_ctx, tools, model_settings):
                yield item
            return

        def make_source(extra: str | None):
            ctx = chat_ctx
            if extra:
                ctx = chat_ctx.copy()
                ctx.add_message(role="system", content=extra)
            return self._default_llm_node(ctx, tools, model_settings)

        def on_event(event: dict) -> None:
            guard.record_event(event)
            logger.info(guard_events.log_line(getattr(self._agent_row, "id", "?"), guard.mode, event))

        async for item in output_guard.guarded_stream(
            make_source,
            guard.evidence,
            enforce=guard.enforcing,
            specialist_line=settings.guard_specialist_line,
            harmless_units=guard.harmless_units,
            on_event=on_event,
        ):
            yield item

    def _observe_escalation(self, new_message: agents.llm.ChatMessage, kb_searched_empty: bool) -> None:
        """Shadow mode: score this caller turn and log the decision. Never changes the reply, never raises."""
        state = self.escalation
        if state is None or self.bridge.active:
            return
        try:
            text = new_message.text_content or ""
            decision = state.on_user_turn(
                text, kb_empty=bool(kb_searched_empty) and escalation_mod.looks_like_question(text)
            )
            logger.info(escalation_mod.log_line(self._agent_row.id, "shadow", decision, state.handoff_mode))
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_ESCALATION_FAILED", getattr(self._agent_row, "id", "?"))

    async def _ground_turn(self, turn_ctx: agents.llm.ChatContext, new_message: agents.llm.ChatMessage) -> bool:
        """The original turn hook (bridge handling, then Knowledge Base grounding). Returns True only when a KB search
        ran and found nothing, which the escalation state counts as a weak "KB empty" signal."""
        if self.bridge.active:
            # A human is on the call with the caller. The AI hears only the caller here, so without this it answered every
            # sentence the caller said TO the human. Stay silent unless the caller speaks TO the AI (not merely ABOUT it:
            # "we built Sahos for safety" is a description). Raising StopResponse makes LiveKit ignore the turn (no LLM
            # reply, no speech); it also skips the KB search and thinking phrases below.
            heard = new_message.text_content or ""
            action = bridge_decide(
                heard, self._wake_words, self.bridge, kb_gate.is_filler_turn,
                check_in_enabled=settings.transfer_check_in_enabled,
                follow_up_max_words=settings.transfer_follow_up_max_words,
            )
            if action == CHECK_IN:
                self.bridge.mark_check_in()
                self.bridge.arm_follow_up()
                logger.info("[agent=%s] LIVEKIT_BRIDGE_CHECK_IN source=caller", self._agent_row.id)
                try:
                    self.session.say("Did you need me?", allow_interruptions=True)
                except Exception:
                    logger.exception("[agent=%s] LIVEKIT_BRIDGE_CHECK_IN_FAILED", self._agent_row.id)
                raise agents.llm.StopResponse()
            if action == IGNORE:
                logger.info("[agent=%s] LIVEKIT_BRIDGE_SUPPRESSED_REPLY chars=%d", self._agent_row.id, len(heard))
                raise agents.llm.StopResponse()
            self.bridge.arm_follow_up()  # a quick next question needs no name for a few seconds
            logger.info("[agent=%s] LIVEKIT_BRIDGE_ADDRESSED", self._agent_row.id)
            turn_ctx.add_message(
                role="system",
                content=(
                    "You are on a three-way call: the caller is also talking to a human colleague. The caller has just "
                    "spoken to you directly. Answer only what was asked, in one or two short sentences, then say nothing "
                    "more until you are spoken to again."
                ),
            )
        if not self._kb_collection_ids:
            return False
        query = new_message.text_content
        if not query:
            return False
        if settings.kb_skip_fillers and kb_gate.is_filler_turn(query):
            # A bare acknowledgement ("yes", "haan", "ঠিক আছে") can't be answered from a KB, so
            # skip the ~1-1.5 s embedding+Pinecone round-trip and let the agent reply at once.
            logger.info("[agent=%s] LIVEKIT_KB_SKIPPED filler turn: %r", self._agent_row.id, query[:40])
            return False
        try:
            texts = await self._search_kb(query)
        except asyncio.TimeoutError:
            logger.warning(
                "[agent=%s] LIVEKIT_KB_TIMEOUT after %.1fs — replying without KB context",
                self._agent_row.id, settings.kb_timeout_s,
            )
            return False
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_KB_RETRIEVAL_FAILED", self._agent_row.id)
            return False
        if not texts:
            return True
        guard = getattr(self, "guard", None)
        if guard is not None:
            with contextlib.suppress(Exception):
                guard.evidence.add_kb_chunks(texts)  # only chunks retrieved THIS turn are evidence for a price
        context_text = "\n\n".join(texts)
        if context_text:
            turn_ctx.add_message(role="system", content=f"Relevant knowledge base context:\n{context_text}")
        return False


def _tool_parameters_to_json_schema(parameters: list[dict] | None) -> dict:
    """Turns a Tool row's builder-friendly parameter list ([{name, type, description, required}])
    into the JSON Schema `function_tool(raw_schema=...)` needs — confirmed via
    RawFunctionDescription in the installed package: {name, description, parameters: <JSON Schema
    object>}."""
    # Names are made valid for the LLM API (a name like "WhatsApp No" is rejected with a 4xx that silences the agent);
    # see app/services/tool_names.py. The webhook still receives the names the user defined (mapped back in _call).
    return tool_names.sanitize_parameters(parameters)[0]


# H19: what the model reads back when the tool guard stops a call. Fixed text, no call content. The model is told plainly that the
# action has NOT happened, so it cannot tell the caller it did.
_GUARD_TEXT_ASKED = (
    "Not done yet. The caller has not confirmed this action. The confirmation question has just been asked to the caller. "
    "Wait for the caller's answer. Do not repeat the question and do not say the action is done."
)
_GUARD_TEXT_WAITING = (
    "Not done yet. Still waiting for the caller to answer the confirmation question. Do not call this tool again until "
    "the caller says yes. Do not say the action is done."
)
_GUARD_TEXT_DUPLICATE = "This exact action was already done or is already in progress. Do not run it again. Tell the caller it is handled."
_GUARD_TEXT_NOT_ALLOWED = "This tool is not available. Do not say the action is done."
_GUARD_TEXT_INVALID = "The details given to this tool are not valid. Ask the caller for the missing or correct details, then try again."
_GUARD_TEXT_ERROR = "This action could not be verified, so it was not done. Do not say it is done. Offer to have a colleague follow up."


async def _run_tool_guard(guard: GuardState, name: str, args: dict, session) -> tuple[str | None, str | None]:
    """(text for the model when the call is stopped, idempotency key when it may run). Shadow mode only records what the guard
    would do and lets the call run. A bug inside the guard fails closed for a write tool and open for a read tool."""
    try:
        if not guard.enforcing:
            await guard_tools.allow_tool(guard, name, args, dry_run=True)
            return None, None
        decision = await guard_tools.allow_tool(guard, name, args)
        if decision.allowed:
            return None, decision.key
        if decision.question:
            session.say(decision.question, allow_interruptions=True)  # the system speaks it, so "asked" is a fact, not a hope
            guard.mark_question_asked()
            return _GUARD_TEXT_ASKED, None
        return {
            guard_tools.R_NEEDS_CONFIRMATION: _GUARD_TEXT_WAITING,
            guard_tools.R_DUPLICATE: _GUARD_TEXT_DUPLICATE,
            guard_tools.R_NOT_ALLOWED: _GUARD_TEXT_NOT_ALLOWED,
            guard_tools.R_INVALID: _GUARD_TEXT_INVALID,
        }.get(decision.reason, _GUARD_TEXT_ERROR), None
    except Exception:
        logger.exception("LIVEKIT_GUARD_TOOL_FAILED tool=%s", name)
        if guard.enforcing and guard.tool_write.get(name, True):
            return _GUARD_TEXT_ERROR, None
        return None, None


async def _guard_tool_done(guard: GuardState, key: str | None, body: str) -> None:
    """The tool succeeded: its structured fields become price evidence, and the action is remembered. Never raises."""
    try:
        guard.evidence.add_tool_result(body)
        if key:
            await guard_tools.mark_done(guard, key)
    except Exception:
        logger.exception("LIVEKIT_GUARD_TOOL_DONE_FAILED")


async def _guard_tool_failed(guard: GuardState, key: str | None) -> None:
    """The tool failed: free the key so a retry can run. Never raises."""
    try:
        await guard_tools.release(guard, key)
    except Exception:
        logger.exception("LIVEKIT_GUARD_TOOL_RELEASE_FAILED")


def _make_webhook_tool(
    tool_row: ToolModel,
    *,
    session: agents.AgentSession,
    message_before_tool_runs: str | None,
    call_context: dict | None = None,
    tool_name: str | None = None,
    guard: GuardState | None = None,
) -> agents.llm.RawFunctionTool:
    """Wraps one Tool DB row as a real LiveKit tool the LLM can call mid-call. Confirmed via
    direct construction against the installed package: a dynamically (DB-)defined tool is built by
    calling `function_tool()` as a plain function — not decorator syntax — passing `raw_schema=`,
    wrapping an `async def _call(raw_arguments: dict[str, object])` function; the framework's own
    tool executor (voice/tool_executor.py -> llm/utils.py::_prepare_function_arguments) always
    calls a RawFunctionTool with a single `raw_arguments` dict keyword, never per-parameter kwargs
    — confirmed by reading that source directly, not assumed."""
    headers = {h["key"]: h["value"] for h in (tool_row.headers or []) if h.get("key")}
    method = (tool_row.http_method or "POST").upper()
    llm_name = tool_name or tool_names.tool_name(tool_row.name)  # what the model sees: always a name the LLM API accepts
    parameters_schema, original_names = tool_names.sanitize_parameters(tool_row.parameters)
    if guard is not None:
        # H19: only our own builders put a tool on the allowed list. A row without the flag follows its method (GET = lookup).
        flag = getattr(tool_row, "requires_confirmation", None)
        guard.register_tool(llm_name, write=(method != "GET") if flag is None else bool(flag), schema=parameters_schema)

    async def _call(raw_arguments: dict[str, object]) -> str:
        guard_key: str | None = None
        if guard is not None:
            blocked_text, guard_key = await _run_tool_guard(guard, llm_name, raw_arguments, session)
            if blocked_text is not None:
                logger.info("LIVEKIT_GUARD_TOOL_STOPPED tool=%s", llm_name)
                return blocked_text
        if message_before_tool_runs:
            # Not awaited — the webhook call can take a moment, and the caller shouldn't sit in
            # silence. Same session.say() primitive already proven for Call Transfers'
            # talk_while_waiting_message (_make_transfer_tool, below).
            session.say(message_before_tool_runs, allow_interruptions=True)
        # The model uses the sanitised parameter names; the workflow gets the names the user defined.
        arguments = {original_names.get(k, k): v for k, v in raw_arguments.items()}
        if call_context is not None and method not in ("GET", "DELETE"):
            # What we already know about this caller (call id, name, email, custom fields) goes to n8n with every call,
            # so a workflow never depends on the LLM repeating a value correctly. The key is reserved: the model can't
            # forge it. GET/DELETE have no body, so they only receive the model's own arguments.
            arguments["callContext"] = call_context
        try:
            result = await call_tool_webhook(
                url=tool_row.url,
                http_method=tool_row.http_method or "POST",
                headers=headers,
                timeout_ms=tool_row.timeout_ms,
                arguments=arguments,
            )
            result["response"].raise_for_status()
            if guard is not None:
                await _guard_tool_done(guard, guard_key, result["body"] or "")
            # Truncated so a large/binary response can't blow up the LLM's context on the next turn. An empty body (a
            # workflow that answers with nothing) must not reach the model as an empty tool result.
            return result["body"] or f"The tool ran successfully (HTTP {result.get('status', 200)}) and returned no content."
        except Exception as e:
            if guard is not None:
                await _guard_tool_failed(guard, guard_key)
            logger.exception("LIVEKIT_TOOL_CALL_FAILED tool=%s url=%s", tool_row.name, tool_row.url)
            # ToolError's message is the one thing the LLM actually sees back — a plain exception
            # would surface as an opaque failure it can't react to or explain to the caller.
            raise agents.llm.ToolError(f"The {tool_row.name} tool failed: {e}") from e

    return agents.llm.function_tool(
        _call,
        raw_schema={
            "name": llm_name,
            "description": tool_row.description or f"Calls the {tool_row.name} workflow.",
            "parameters": parameters_schema,
        },
    )


def build_custom_tools(
    agent_row: AgentModel,
    db: Session,
    *,
    session: agents.AgentSession,
    call_context: dict | None = None,
    guard: GuardState | None = None,
) -> list[agents.llm.RawFunctionTool]:
    """Loads this agent's enabled Tools-tab webhook tools (app/models/tool.py rows referenced by
    agent_row.tool_configs) and wraps each as a real callable LiveKit tool. A tool_configs entry
    whose toolId no longer resolves to a real Tool row (deleted after being attached) is silently
    skipped, not a crash — same "stale reference is dropped, not fatal" behavior as everywhere else
    an id is stored in a JSON blob on this model (e.g. mcp_servers, knowledge_collection_ids)."""
    configs = agent_row.tool_configs or []
    messages_by_id = {
        str(c["toolId"]): c.get("messageBeforeToolRuns")
        for c in configs
        if c.get("enabled", True) and c.get("toolId")
    }
    if not messages_by_id:
        return []
    # Only tools of the agent's own tenant: a tool id saved on the agent that belongs to another tenant is dropped, never called
    # (a Tool carries a webhook URL and its headers, which are secrets).
    # Ordered by name then id so the tool list is the same on every call. The tools are part of the prefix a provider caches,
    # so an order the database chooses at random would break the cache (and made the unique tool names depend on that order).
    rows = db.scalars(
        select(ToolModel)
        .where(
            ToolModel.id.in_(messages_by_id.keys()),
            ToolModel.tenant_id == agent_row.tenant_id,
            # a tool in Deleted tools or removed is never offered to a call (a restore brings it back)
            ToolModel.deleted_at.is_(None),
            ToolModel.removed_at.is_(None),
        )
        .order_by(ToolModel.name, ToolModel.id)
    ).all()
    extra = {"call_context": call_context} if call_context is not None else {}
    if guard is not None:
        extra["guard"] = guard  # H19: each tool registers itself on the guard's allowed list and runs through it
    used: set[str] = set()
    tools = []
    shown = []
    for row in rows:
        llm_name = tool_names.tool_name(row.name, used)  # unique per call and always accepted by the LLM API
        shown.append(f"{row.name!r} -> {llm_name}")
        tools.append(
            _make_webhook_tool(
                row, session=session, message_before_tool_runs=messages_by_id.get(str(row.id)), tool_name=llm_name, **extra
            )
        )
    # One line per call: a rejected Tool schema is the usual reason an agent goes silent once a Tool is attached.
    logger.info("[agent=%s] LIVEKIT_TOOLS_OFFERED_CUSTOM tools=%s", getattr(agent_row, "id", "?"), shown)
    return tools


def build_mcp_toolsets(agent_row: AgentModel) -> list[lk_mcp.MCPToolset]:
    """Wires the already-persisted Tools-tab "MCP Servers" section into the real call — this data
    was already saved to agent_row.mcp_servers and shaped almost exactly like
    `agents.llm.mcp.MCPServerHTTP`'s own constructor (name/url/timeoutMs/headers/enabled), but
    nothing previously read it when building a session. `MCPToolset` (not passing `mcp_servers=`
    directly to Agent/AgentSession) is used because the latter is confirmed deprecated in the
    installed package: constructing it logs "passing MCP servers to AgentSession or Agent is
    deprecated... Use `MCPToolset` instead" even though it still works."""
    servers = agent_row.mcp_servers or []
    toolsets: list[agents.llm.mcp.MCPToolset] = []
    for i, server in enumerate(servers):
        if not server.get("enabled", True) or not server.get("url"):
            continue
        headers = {h["key"]: h["value"] for h in server.get("headers", []) if h.get("key")}
        timeout_s = (server.get("timeoutMs") or 10000) / 1000
        mcp_server = lk_mcp.MCPServerHTTP(url=server["url"], headers=headers, timeout=timeout_s)
        toolsets.append(lk_mcp.MCPToolset(id=server.get("name") or f"mcp_server_{i}", mcp_server=mcp_server))
    return toolsets


def _transfer_dial_route(db: Session, agent_row: AgentModel) -> tuple[str | None, str | None]:
    """(from_number, trunk_id) for a bridge transfer: the caller ID and outbound trunk this agent's own calls use (same
    lookups as outbound dialing). A transfer that presented no caller ID of its own was refused by the carrier with
    "403 Forbidden (permission_denied)" while the call's own leg, which presents the agent's number, went through.
    An agent with no outbound mapping (an inbound-only agent) falls back to the number behind its inbound mapping, the
    number its customers dial, which the account owns too.
    None for either = unknown / default. Never raises: a lookup problem must not stop the call."""
    try:
        from app.services.livekit_inbound import (
            resolve_inbound_number,
            resolve_outbound_caller_number,
            resolve_outbound_trunk_id,
        )

        number = resolve_outbound_caller_number(db, agent_row.id)
        source = "outbound"
        if not number:
            number = resolve_inbound_number(db, agent_row.id)
            source = "inbound" if number else "none"
        logger.info("[agent=%s] LIVEKIT_TRANSFER_ROUTE source=%s from=%s", agent_row.id, source, _mask_number(number))
        return number, resolve_outbound_trunk_id(db, number)
    except Exception:
        logger.exception("[agent=%s] LIVEKIT_TRANSFER_ROUTE_LOOKUP_FAILED — using the defaults", agent_row.id)
        return None, None


def _mask_number(number: str | None) -> str:
    """Last 4 digits only, for logs (phone numbers are personal data)."""
    digits = re.sub(r"\D", "", number or "")
    return f"****{digits[-4:]}" if digits else "(none)"


def tool_name_for_transfer(name: str) -> str:
    """The LLM-visible tool name for a Call Transfers entry, e.g. 'Sales team' -> 'transfer_to_sales_team'."""
    return "transfer_to_" + re.sub(r"[^a-z0-9_]", "_", name.lower()).strip("_")


def _make_transfer_tool(
    transfer: CallTransfer,
    *,
    session: agents.AgentSession,
    room: rtc.Room,
    call_id: uuid.UUID,
    caller_phone: str | None,
    trunk_id: str | None = None,
    from_number: str | None = None,
    bridge: BridgeState | None = None,
    agent_name: str | None = None,
) -> agents.llm.RawFunctionTool:
    """Wraps one Call Transfers-tab entry as a real LLM-callable tool. sip_method — not
    handoff_mode — drives the actual mechanism, since it names the real SIP operation
    ("invite" vs "refer") the code below performs; see app/schemas/call_transfer.py's docstring.
    Failure handling mirrors _make_webhook_tool exactly: any failure, including a
    TransferSIPParticipant call that returns successfully but reports STS_TRANSFER_FAILED (it does
    not always raise on failure — confirmed against the real response shape), is surfaced as a
    ToolError so the LLM can apologize and offer an alternative instead of the call going silent."""

    connected = False  # a bridge that was answered; further presses must not dial the same person again

    async def _call(raw_arguments: dict[str, object]) -> str:
        nonlocal connected
        if connected:
            logger.info("[call=%s] LIVEKIT_TRANSFER_ALREADY_CONNECTED name=%s", call_id, transfer.name)
            return f"{transfer.name} is already on the call with the caller. Stay quiet unless you are spoken to."
        if transfer.talk_while_waiting and transfer.talk_while_waiting_message:
            # Not awaited — dialing out can take several seconds, and the caller shouldn't sit in
            # silence while it's in flight. session.say() is the one primitive already proven for
            # speaking outside the LLM's own turn (the greeting, the silence-watchdog prompts).
            session.say(transfer.talk_while_waiting_message, allow_interruptions=True)
        elif transfer.sip_method == "invite":
            # A bridge now waits for the human to answer (up to the ring duration), so never leave the caller in silence.
            session.say("One moment please, I'm connecting you.", allow_interruptions=True)
        logger.info(
            "[call=%s] LIVEKIT_TRANSFER_REQUESTED name=%s method=%s destination=%s trunk=%s from=%s",
            call_id, transfer.name, transfer.sip_method, _mask_number(transfer.phone_number),
            trunk_id or "default", _mask_number(from_number),
        )
        try:
            if transfer.sip_method == "invite":
                await livekit_dispatch.dial_transfer_participant(
                    room_name=room.name, call_id=call_id, transfer=transfer, caller_phone=caller_phone,
                    trunk_id=trunk_id, from_number=from_number,
                )
                connected = True
                logger.info("[call=%s] LIVEKIT_TRANSFER_OK name=%s method=invite answered=true", call_id, transfer.name)
                human_identity = f"transfer-{call_id}"
                stay_silent = bridge is not None and settings.transfer_stay_silent
                if stay_silent:
                    # From here the AI is muted (OmniBoundAgent.on_user_turn_completed) and its idle timer paused
                    # (watch_caller_silence) until the caller addresses it by name or the human leaves.
                    bridge.activate(human_identity)
                    logger.info("[call=%s] LIVEKIT_BRIDGE_ACTIVE human=%s", call_id, human_identity)

                wake = wake_words(agent_name)

                def _decide_for_human(text: str) -> str:
                    return bridge_decide(
                        text, wake, bridge, kb_gate.is_filler_turn,
                        check_in_enabled=settings.transfer_check_in_enabled,
                        follow_up_max_words=settings.transfer_follow_up_max_words,
                    )

                def _act_on_human(action: str, text: str) -> None:
                    # The human spoke to the AI (or it is unclear): answer briefly, or politely check in; stay quiet otherwise.
                    if not bridge.active:
                        return
                    if action == CHECK_IN:
                        bridge.mark_check_in()
                        bridge.arm_follow_up()
                        logger.info("[call=%s] LIVEKIT_BRIDGE_CHECK_IN source=human", call_id)
                        session.say("Did you need me?", allow_interruptions=True)
                    elif action == ANSWER:
                        bridge.arm_follow_up()
                        quote = call_context.sanitize_value(text)  # no braces / newlines / instructions smuggled in
                        logger.info("[call=%s] LIVEKIT_BRIDGE_HUMAN_ADDRESSED chars=%d", call_id, len(text))
                        session.generate_reply(
                            instructions=(
                                f'The human colleague on this call just said to you: "{quote}". Answer them in one or two '
                                "short sentences, speaking to both people on the call, then stay silent again until you "
                                "are spoken to."
                            ),
                            allow_interruptions=True,
                        )

                hush_enabled = settings.transfer_hush_enabled

                def _detect_for_human(text: str) -> str | None:
                    return detect_command(text, wake, ai_speaking=bridge.ai_speaking, hushed=bridge.hushed())

                def _on_human_command(cmd: str, text: str) -> None:
                    """The human told the AI to stop and wait ("Sahos, one second"), or to go ahead again."""
                    if not bridge.active:
                        return
                    if cmd == HUSH:
                        if not bridge.hush():
                            return  # already hushed: only the timer was extended; no second "Okay."
                        logger.info("[call=%s] LIVEKIT_BRIDGE_HUSH chars=%d", call_id, len(text))
                        try:
                            pending = session.interrupt()  # cut the AI off now and drop any reply it had queued
                            if pending is not None and hasattr(pending, "add_done_callback"):
                                pending.add_done_callback(lambda f: f.cancelled() or f.exception())
                        except Exception:
                            logger.exception("[call=%s] LIVEKIT_BRIDGE_INTERRUPT_FAILED", call_id)
                        session.say("Okay.", allow_interruptions=True)
                    elif cmd == RESUME:
                        bridge.resume()
                        bridge.arm_follow_up()
                        logger.info("[call=%s] LIVEKIT_BRIDGE_RESUME source=human", call_id)
                        session.generate_reply(
                            instructions=(
                                "The human colleague told you to go ahead. If the caller's last question is still "
                                "unanswered, answer it briefly in one or two short sentences; otherwise just say you are "
                                "here. Then stay silent until you are spoken to."
                            ),
                            allow_interruptions=True,
                        )

                if stay_silent:
                    try:
                        def _on_ai_state(ev) -> None:
                            if not bridge.active:
                                return
                            new_state = getattr(ev, "new_state", None)
                            bridge.ai_speaking = new_state == "speaking"  # lets a bare "be quiet" stop it without the name
                            # The follow-up window opens when the AI finishes speaking after an answer or a check-in.
                            if getattr(ev, "old_state", None) == "speaking" and new_state != "speaking":
                                bridge.on_ai_finished_speaking()

                        session.on("agent_state_changed", _on_ai_state)
                    except Exception:
                        logger.exception("[call=%s] LIVEKIT_BRIDGE_FOLLOW_UP_HOOK_FAILED", call_id)

                listener = None
                if stay_silent and settings.transfer_human_wake_enabled and getattr(session, "stt", None) is not None:
                    try:
                        # The session hears only the caller's leg; listen to the human's leg too, for the wake words only.
                        listener = HumanWakeListener(
                            room=room, human_identity=human_identity, stt_obj=session.stt, vad=getattr(session, "vad", None),
                            decide=_decide_for_human, on_action=_act_on_human,
                            command=_detect_for_human if hush_enabled else None,
                            on_command=_on_human_command if hush_enabled else None,
                            label=f"[call={call_id}]",
                        )
                        listener.start()
                    except Exception:
                        # Never let this turn a connected transfer into a reported failure.
                        logger.exception("[call=%s] LIVEKIT_BRIDGE_LISTEN_SETUP_FAILED", call_id)
                        listener = None

                def _on_participant_left(participant, *_args) -> None:
                    nonlocal connected
                    if getattr(participant, "identity", None) != human_identity:
                        return  # the caller (or anyone else) leaving is handled by the worker as the end of the call
                    connected = False  # the human is gone: a later transfer request may dial again
                    if listener is not None:
                        listener.stop()
                    if stay_silent and bridge.active:
                        bridge.deactivate()
                        logger.info("[call=%s] LIVEKIT_BRIDGE_ENDED reason=human_left", call_id)
                        try:
                            # Never leave the caller in silence after the human hangs up.
                            session.say("Is there anything else I can help you with?", allow_interruptions=True)
                        except Exception:
                            logger.exception("[call=%s] LIVEKIT_BRIDGE_RESUME_FAILED", call_id)

                try:
                    room.on("participant_disconnected", _on_participant_left)
                    if listener is not None:
                        room.on("disconnected", lambda *_a: listener.stop())
                except Exception:
                    # The human IS on the call: failing to watch for them leaving must not turn a connected transfer
                    # into a reported failure. The only loss is the "anything else?" resume line.
                    logger.exception("[call=%s] LIVEKIT_BRIDGE_WATCH_FAILED", call_id)
                return (
                    f"{transfer.name} answered and has joined the call, so the caller can now hear them. "
                    "Introduce them in one short sentence, then say nothing more: stay completely silent while they talk "
                    "and speak again only if the caller addresses you by name."
                )

            result = await livekit_dispatch.cold_transfer_caller(
                room_name=room.name, caller_identity=f"caller-{call_id}", transfer=transfer
            )
            if result.status != lk_api.SIPTransferStatus.STS_TRANSFER_SUCCESSFUL:
                raise RuntimeError(f"transfer status={result.status} reason={result.reason}")
            logger.info("[call=%s] LIVEKIT_TRANSFER_OK name=%s method=refer", call_id, transfer.name)
            return f"Transferred the call: the caller is now connected directly to {transfer.name}."
        except Exception as e:
            # str(e) of a SipCallError names the SIP status, e.g. "SIP call failed: 486 Busy Here".
            logger.exception("LIVEKIT_TRANSFER_FAILED transfer=%s call=%s reason=%s", transfer.name, call_id, e)
            raise agents.llm.ToolError(
                f"The transfer to {transfer.name} could not be completed ({e}). "
                "Let the caller know and offer to keep helping directly."
            ) from e

    tool_name = tool_name_for_transfer(transfer.name)
    return agents.llm.function_tool(
        _call,
        raw_schema={
            "name": tool_name or "transfer_call",
            "description": transfer.description or f"Transfer the call to {transfer.name}.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    )


def build_transfer_tools(
    agent_row: AgentModel,
    *,
    session: agents.AgentSession,
    room: rtc.Room,
    call_id: uuid.UUID,
    caller_phone: str | None,
    trunk_id: str | None = None,
    from_number: str | None = None,
    bridge: BridgeState | None = None,
) -> list[agents.llm.RawFunctionTool]:
    """Loads this agent's enabled Call Transfers (Agent.call_transfers) and wraps each as a real
    callable LiveKit tool — same "DB config becomes a live tool" shape as build_custom_tools."""
    raw = agent_row.call_transfers or []
    transfers = [CallTransfer.model_validate(t) for t in raw if t.get("enabled", True)]
    # One line per call, so "the agent never tried to transfer" can be told apart from "this agent has no transfer tool at all".
    logger.info(
        "[agent=%s] LIVEKIT_TRANSFERS_OFFERED saved=%d enabled=%d tools=%s",
        agent_row.id, len(raw), len(transfers), [tool_name_for_transfer(t.name) for t in transfers],
    )
    return [
        _make_transfer_tool(
            t, session=session, room=room, call_id=call_id, caller_phone=caller_phone, trunk_id=trunk_id,
            from_number=from_number, bridge=bridge, agent_name=getattr(agent_row, "name", None),
        )
        for t in transfers
    ]


def _load_call_context(db: Session, call_id: uuid.UUID, caller_name: str | None, caller_phone: str | None) -> dict[str, str]:
    """{{context.<key>}} values for this call: the linked Contact's (live) or the Call row's ad-hoc data. Never raises
    (a lookup problem must not stop a call); falls back to just the name/phone already resolved by the worker."""
    try:
        call = db.get(CallModel, call_id)
        contact = db.get(ContactModel, call.contact_id) if call is not None and call.contact_id else None
        ctx = call_context.context_for_call(contact, call)
    except Exception:
        logger.exception("[call=%s] LIVEKIT_CALL_CONTEXT_FAILED — continuing with name/phone only", call_id)
        ctx = {}
    if caller_name and "candidate_name" not in ctx:
        ctx["candidate_name"] = call_context.sanitize_value(caller_name)
    if caller_phone and "caller_number" not in ctx:
        ctx["caller_number"] = call_context.sanitize_value(caller_phone)
    return ctx


def build_clock_tools() -> list[agents.llm.RawFunctionTool]:
    """`get_current_time(timezone)`: the real date/time in the zone the caller picked. The LLM has no clock
    and is unreliable at zone arithmetic, so it asks this tool (see app/services/clock.py)."""

    async def _call(raw_arguments: dict[str, object]) -> str:
        zone = clock.resolve_timezone(str(raw_arguments.get("timezone") or ""))
        if zone is None:
            raise agents.llm.ToolError(
                "That time zone wasn't recognised. Ask the caller for their city or a zone like "
                "'America/New_York' or 'India', then try again."
            )
        return json.dumps(clock.current_time_info(zone))

    return [
        agents.llm.function_tool(
            _call,
            raw_schema={
                "name": "get_current_time",
                "description": (
                    "Get today's real date and current time in a time zone (an IANA name like America/New_York, "
                    "or a city/zone the caller said such as 'India' or 'Eastern'). Call it before resolving "
                    "'today', 'tomorrow' or any weekday for a booking."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {"timezone": {"type": "string", "description": "Time zone or city, e.g. America/New_York"}},
                    "required": ["timezone"],
                },
            },
        )
    ]


def build_kb_query_tools(collection_ids: list[uuid.UUID], tenant_id: uuid.UUID,
                         used_names: set[str] | None = None, *,
                         guard: GuardState | None = None) -> list[agents.llm.RawFunctionTool]:
    """On-demand schema and exact lookup; no full dataset goes into the prompt."""
    if not settings.kb_structured_enabled or not collection_ids:
        return []
    taken = set(used_names or ())
    def unique(base: str) -> str:
        name, number = base, 1
        while name in taken:
            number += 1
            name = f"{base}_{number}"
        taken.add(name)
        return name
    query_name = unique("query_knowledge_base")
    schema_name = unique("get_knowledge_schema")
    structured_lookup_generation = 0

    def _lookup(request: str | dict) -> list[dict]:
        with SessionLocal() as db:
            bind_session(db, tenant_id)
            active = list(db.scalars(select(KnowledgeBase.id).where(
                KnowledgeBase.id.in_(collection_ids), KnowledgeBase.tenant_id == tenant_id,
                KnowledgeBase.deleted_at.is_(None), KnowledgeBase.purged_at.is_(None),
            )).all())
            if not active:
                logger.info("LIVEKIT_KB_TOOL_SKIPPED reason=no_active_collections")
                return []
            return kb_retrieval.search_request(db, active, tenant_id, request)

    async def query(raw_arguments: dict[str, object]) -> str:
        nonlocal structured_lookup_generation
        logger.info("LIVEKIT_KB_TOOL_CALLED tool=%s", query_name)
        raw = raw_arguments.get("request")
        if not isinstance(raw, str) or not raw.strip():
            logger.info("LIVEKIT_KB_TOOL_REJECTED reason=invalid_request_argument")
            raise agents.llm.ToolError("Provide a plain question or a structured JSON request string.")
        generation = None
        try:
            payload = kb_retrieval.parse_structured_request(raw)
            if guard is not None and payload is not None:
                structured_lookup_generation += 1
                generation = structured_lookup_generation
                guard.evidence.replace_structured_kb_fields(None)
            results = await asyncio.to_thread(_lookup, payload if payload is not None else raw)
        except (structured_retrieval.InvalidFilter, structured_retrieval.CombinedUnavailable) as exc:
            logger.info("LIVEKIT_KB_TOOL_REJECTED reason=%s", type(exc).__name__)
            raise agents.llm.ToolError(str(exc)) from exc
        logger.info("LIVEKIT_KB_TOOL_RESULT matches=%d", len(results))
        if guard is not None and (generation is None or generation == structured_lookup_generation):
            record_fields = None
            if (payload is not None and payload["mode"] == "structured"
                    and payload.get("topK") != 1 and len(results) == 1):
                record_fields = results[0].get("fields")
            if isinstance(record_fields, dict):
                guard.evidence.replace_structured_kb_fields(record_fields)
            else:
                guard.evidence.add_kb_chunks(row["text"] for row in results if row.get("text"))
        return json.dumps({"results": results, "noMatch": not bool(results)}, ensure_ascii=False)

    async def fields(raw_arguments: dict[str, object]) -> str:
        prefix = raw_arguments.get("prefix")
        if prefix is not None and not isinstance(prefix, str):
            raise agents.llm.ToolError("prefix must be text.")
        def load():
            with SessionLocal() as db:
                bind_session(db, tenant_id)
                names = structured_retrieval.schema(db, collection_ids, tenant_id)
                if prefix:
                    names = [name for name in names if name.startswith(prefix)]
                return names
        names = await asyncio.to_thread(load)
        return json.dumps({"fields": names[:30], "more": len(names) > 30}, ensure_ascii=False)

    return [
        agents.llm.function_tool(query, raw_schema={
            "name": query_name,
            "description": (
                "Search attached knowledge bases. Use a plain question for semantic search. "
                f"For exact field lookup first call {schema_name}, then pass a JSON string such as "
                "{\"mode\":\"structured\",\"filters\":{\"field\":\"value\"}}. "
                "Do not invent a field name. An empty results array means no exact match. "
                "Keep all returned fields from the same exact record available for follow-up questions. "
                "Run a new lookup when the caller asks about a different record or needs current information."
            ),
            "parameters": {"type": "object", "properties": {"request": {"type": "string"}}, "required": ["request"]},
        }),
        agents.llm.function_tool(fields, raw_schema={
            "name": schema_name,
            "description": "List exact searchable field names in the attached structured knowledge bases. Returns names, never record values.",
            "parameters": {"type": "object", "properties": {"prefix": {"type": "string", "description": "Optional field-name prefix to narrow a large schema"}}},
        }),
    ]


def build_escalation_state(agent_row: AgentModel, session: agents.AgentSession) -> escalation_mod.EscalationState | None:
    """The call's EscalationState, with its session listeners attached, or None when blended routing is off for this agent
    (the agent's own setting, or the master kill switch `llm_routing_enabled`)."""
    mode = provider_mapping.effective_routing_mode(getattr(agent_row, "llm_routing_mode", "off"))
    if mode == "off":
        return None
    try:
        has_transfer = any(
            isinstance(t, dict) and t.get("enabled", True) for t in (getattr(agent_row, "call_transfers", None) or [])
        )
        state = escalation_mod.EscalationState(
            escalation_mod.EscalationConfig.from_settings(settings),
            handoff_mode=escalation_mod.effective_handoff_mode(
                settings.llm_routing_handoff_mode, agent_row.id, settings.llm_routing_handoff_agent_ids
            ),
            has_transfer=has_transfer,
        )
        attach_escalation_hooks(session, state)
        logger.info(
            "[agent=%s] LIVEKIT_ESCALATION_ENABLED routing=%s handoff_mode=%s has_transfer=%s",
            agent_row.id, mode, state.handoff_mode, has_transfer,
        )
        return state
    except Exception:
        # Never let a scoring problem stop a call from starting.
        logger.exception("[agent=%s] LIVEKIT_ESCALATION_SETUP_FAILED", getattr(agent_row, "id", "?"))
        return None


def attach_escalation_hooks(session: agents.AgentSession, state: escalation_mod.EscalationState) -> None:
    """Feeds the call's EscalationState from three LiveKit session events. Each handler is wrapped so a bug here can
    never break the call. Event shapes confirmed in livekit-agents 1.8.2 (livekit.agents.voice.events)."""

    @session.on("conversation_item_added")
    def _esc_item(ev) -> None:
        try:
            item = ev.item
            if getattr(item, "role", None) == "assistant":
                state.observe_agent_reply(getattr(item, "text_content", None))
        except Exception:
            logger.exception("LIVEKIT_ESCALATION_HOOK_FAILED event=conversation_item_added")

    @session.on("function_tools_executed")
    def _esc_tools(ev) -> None:
        try:
            for call, output in ev.zipped():
                state.observe_tool_result(getattr(output, "name", None) or getattr(call, "name", None), bool(output.is_error))
        except Exception:
            logger.exception("LIVEKIT_ESCALATION_HOOK_FAILED event=function_tools_executed")

    @session.on("overlapping_speech")
    def _esc_overlap(ev) -> None:
        try:
            if getattr(ev, "is_interruption", False):
                state.observe_interruption()
        except Exception:
            logger.exception("LIVEKIT_ESCALATION_HOOK_FAILED event=overlapping_speech")


def build_guard_state(agent_row: AgentModel, call_id: uuid.UUID) -> GuardState | None:
    """The call's GuardState (H19), or None when the guard is off for this agent (its own setting, or the master switch
    `guard_enabled`). An "off" agent gets no state, no hooks and no log lines, so it behaves exactly as before."""
    mode = effective_guard_mode(getattr(agent_row, "guard_mode", "off"))
    if mode == "off":
        return None
    try:
        state = GuardState(tenant_id=getattr(agent_row, "tenant_id", None), session_id=call_id, mode=mode)
        if settings.guard_trust_prompt_numbers:
            state.evidence.add_trusted_text(getattr(agent_row, "system_prompt", "") or "")
        logger.info("[agent=%s] LIVEKIT_GUARD_ENABLED mode=%s", getattr(agent_row, "id", "?"), mode)
        return state
    except Exception:
        # Never let a guard setup problem stop a call from starting.
        logger.exception("[agent=%s] LIVEKIT_GUARD_SETUP_FAILED", getattr(agent_row, "id", "?"))
        return None


def build_agent(
    agent_row: AgentModel,
    *,
    kb_collection_ids: list[uuid.UUID],
    vad: silero.VAD,
    db: Session,
    session: agents.AgentSession,
    room: rtc.Room,
    call_id: uuid.UUID,
    caller_phone: str | None = None,
    caller_name: str | None = None,
) -> OmniBoundAgent:
    system_prompt = _apply_guardrails(agent_row.system_prompt or "", agent_row)
    system_prompt = _apply_kb_instructions(system_prompt, agent_row, kb_collection_ids)
    system_prompt = _apply_delivery_style(system_prompt, agent_row)
    system_prompt = _apply_spoken_style(system_prompt, agent_row)
    system_prompt = expressive.apply_to_prompt(system_prompt, agent_row)
    # caller_name/caller_phone come from the call's linked Contact when one exists, or from
    # Bulk Call from CSV's ad-hoc name/phone otherwise (see worker.py::_resolve_call_setup) — both
    # are None for inbound calls with no matched Contact. Also appends
    # UNRESOLVED_TEMPLATE_GUARDRAIL, which stops the LLM from reading raw {{...}} placeholders out
    # loud instead of skipping them naturally when no name/phone is known.
    # Everything known about this caller before the call (email, custom fields...) -> {{context.<key>}} placeholders and
    # the `callContext` sent to n8n by webhook Tools. Test sessions have no Call row, so this is simply empty for them.
    call_vars = _load_call_context(db, call_id, caller_name, caller_phone)
    system_prompt = apply_known_context_vars(system_prompt, caller_name, caller_phone, context=call_vars)
    # The agent's clock (it has none of its own) + the time-zone confirmation rules; the business zone is
    # the agent's existing outbound_timezone setting.
    system_prompt += clock.clock_prompt_block(agent_row.outbound_timezone)
    transfer_from_number, transfer_trunk_id = _transfer_dial_route(db, agent_row) if agent_row.call_transfers else (None, None)
    # set by a successful bridge transfer; read by the agent's turn hook, the silence watchdog and the human listener
    bridge = BridgeState(follow_up_s=settings.transfer_follow_up_s, hush_s=settings.transfer_hush_s)
    # H19 tool guard and price guard (app/guard/). None when guard_mode is "off": nothing changes for that agent.
    guard_state = build_guard_state(agent_row, call_id)
    tools: list = [
        *build_clock_tools(),
        *build_custom_tools(
            agent_row,
            db,
            session=session,
            call_context=call_context.tool_call_context(call_vars, call_id=call_id, agent_id=agent_row.id),
            guard=guard_state,
        ),
        *build_mcp_toolsets(agent_row),
        *build_transfer_tools(
            agent_row,
            session=session,
            room=room,
            call_id=call_id,
            caller_phone=caller_phone,
            trunk_id=transfer_trunk_id,
            from_number=transfer_from_number,
            bridge=bridge,
        ),
    ]
    kb_tools = build_kb_query_tools(
        kb_collection_ids, agent_row.tenant_id,
        {tool.info.name for tool in tools if isinstance(tool, agents.llm.RawFunctionTool)},
        guard=guard_state,
    )
    tools.extend(kb_tools)
    logger.info("[call=%s] LIVEKIT_KB_TOOLS_STATUS enabled=%s collections=%d offered=%d",
                call_id, settings.kb_structured_enabled, len(kb_collection_ids), len(kb_tools))
    # The LLM comes from the Super Admin's registry: the model name, endpoint and API key of the model this agent saved, for THIS company
    # (app/services/llm_resolver.py). A primary that cannot be resolved stops the call from starting, with a clear error and no fallback to
    # the server's own keys. A fallback that cannot be resolved is skipped: the agent runs on the primary alone, and the log says why.
    primary_llm = resolve_llm(db, agent_row.tenant_id, agent_row.llm_primary)
    fallback_llm = None
    if agent_row.llm_fallback:
        try:
            fallback_llm = resolve_llm(db, agent_row.tenant_id, agent_row.llm_fallback)
        except LLMResolveError as exc:
            logger.warning("[agent=%s] LLM_FALLBACK_UNUSABLE %s", agent_row.id, exc)
    # STT and TTS come from the same registry (app/services/speech_resolver.py): the model name and the stored API key of the model this agent
    # saved, for THIS company. Same rules as the LLM: no fallback to the server's own keys, a primary that cannot be resolved stops the call
    # from starting, a fallback that cannot be resolved is skipped and logged.
    primary_stt = resolve_stt(db, agent_row.tenant_id, agent_row.stt_primary)
    fallback_stt = None
    if agent_row.stt_fallback:
        try:
            fallback_stt = resolve_stt(db, agent_row.tenant_id, agent_row.stt_fallback)
        except SpeechResolveError as exc:
            logger.warning("[agent=%s] STT_FALLBACK_UNUSABLE %s", agent_row.id, exc)
    primary_tts = resolve_tts(db, agent_row.tenant_id, agent_row.tts_primary_voice)
    fallback_tts = None
    if agent_row.tts_fallback_voice:
        try:
            fallback_tts = resolve_tts(db, agent_row.tenant_id, agent_row.tts_fallback_voice)
        except SpeechResolveError as exc:
            logger.warning("[agent=%s] TTS_FALLBACK_UNUSABLE %s", agent_row.id, exc)
    # Struggle signals for blended routing (app/livekit/escalation.py). Only for agents whose routing is not "off"
    # agent gets no state, no listeners and no log lines, so it behaves exactly as before.
    escalation_state = build_escalation_state(agent_row, session)
    # H17 conversation dynamics. None when every behaviour is off: the agent then runs exactly as before.
    dynamics = _build_dynamics_for(agent_row, call_id)
    return OmniBoundAgent(
        instructions=system_prompt,
        agent_row=agent_row,
        kb_collection_ids=kb_collection_ids,
        bridge=bridge,
        escalation=escalation_state,
        guard=guard_state,
        dynamics=dynamics,
        tools=tools,
        stt=provider_mapping.build_stt(
            primary_stt,
            fallback_stt,
            agent_row.stt_language,
            strict=agent_row.stt_strict_language_hints,
            fallback_language=agent_row.stt_fallback_language,
            fallback_mode=agent_row.stt_fallback_mode,
            # Fixes a real, confirmed crash: some STT vendors (e.g. OpenAI) don't support
            # streaming at all, and FallbackAdapter raises at construction time unless given a
            # VAD to auto-wrap them in a StreamAdapter instead. See build_stt's own docstring.
            vad=vad,
        ),
        llm=provider_mapping.build_llm(
            primary_llm,
            fallback_llm,
            temperature=agent_row.temperature,
            max_tokens=agent_row.max_tokens,
            fallback_temperature=agent_row.llm_fallback_temperature,
            fallback_max_tokens=agent_row.llm_fallback_max_tokens,
            routing_mode=getattr(agent_row, "llm_routing_mode", "off"),
            agent_id=agent_row.id,
            escalation=escalation_state,
        ),
        tts=provider_mapping.build_tts(
            primary_tts,
            fallback_tts,
            agent_row.tts_primary_voice_id,
            agent_row.tts_fallback_voice_id,
            speaking_rate=agent_row.tts_speaking_rate,
            temperature=agent_row.tts_temperature,
            emotions=agent_row.tts_emotions or None,
            fallback_language=agent_row.tts_fallback_language,
            instructions=expressive.openai_note(agent_row),
        ),
    )


def _build_dynamics_for(agent_row: AgentModel, call_id):
    """The H17 controller for one call, or None when every behaviour is off. Runs inside build_agent, which the worker already runs in
    a thread, so the tenant's lexicon (a short DB read, cached for a few seconds) is loaded here and never on the event loop. The lexicon
    is fixed for the life of the call; the next call sees any change. A failed load means no lexicon, never a failed call."""
    if not dyn_flags.any_enabled(agent_row):
        return None
    lexicon_getter = None
    if dyn_flags.behaviour_enabled("lexicon"):
        try:
            from app.dynamics import lexicon_db

            lexicon = lexicon_db.lexicon_for_tenant(getattr(agent_row, "tenant_id", None))
            lexicon_getter = lambda: lexicon  # noqa: E731
        except Exception:
            logger.warning("[agent=%s] LIVEKIT_DYNAMICS_LEXICON_LOAD_FAILED — no lexicon for this call", getattr(agent_row, "id", "?"))
    dyn_hooks.register_dynamics_lines()
    return build_dynamics(agent_row, call_id=call_id, lexicon_getter=lexicon_getter)


def _live_lexicon(session):
    """The lexicon of the controller on the agent that is currently active, or None. Read at speak time, so the TTS transform (built
    before the agent exists) follows whichever agent is live."""
    dyn = getattr(getattr(session, "current_agent", None), "dynamics", None)
    return dyn.get_lexicon() if dyn is not None else None


def _resolve_turn_detection(model: str) -> str | inference.TurnDetector:
    """Maps the Agent Builder's Engine tab "Model" field to a real turn_detection value —
    confirmed via inspect.signature on the real installed package: the real type is
    Literal["stt", "vad", "realtime_llm", "manual"] | TurnDetector | StreamingTurnDetector, which
    does NOT match this schema's literal values 1:1 (there is no real "english" vs "multilingual"
    distinction in the plain string modes).

    "none" deliberately does NOT map to the real "manual" mode, even though that looks like the
    literal match for a "No turn detection" label — "manual" means the caller's own code must
    explicitly signal every turn boundary, and nothing in this codebase does that. Selecting the
    real "manual" mode would silently and permanently break the agent (it would never detect the
    caller finished speaking, so it would never reply). Mapped to "vad" instead — the safest
    always-functional fallback — rather than reproducing a selectable option that can brick a
    live call with no warning.

    "english_vad"/"multilingual_vad" both use the semantic TurnDetector model (the one already in
    use here previously) rather than the plain "vad" string, since that model is qualitatively
    better at real end-of-turn detection than raw VAD. The specific version split is a judgment
    call, not an officially documented distinction: "multilingual_vad" uses version="v1-mini",
    the one version whose own source (inference/eot/languages.py's LOCAL_LANGUAGES table) ships
    explicit per-language thresholds for ar/de/en/es/fr/hi/id/it/ja/ko/nl/pt/tr/zh — relevant
    here since this project's agents script in Hindi/Bengali-adjacent languages. "english_vad"
    uses the plain default TurnDetector() (version unset), matching this project's prior,
    already-verified default behavior."""
    if model == "vad_only" or model == "none":
        return "vad"
    if model == "stt_only":
        return "stt"
    if model == "multilingual_vad":
        return inference.TurnDetector(version="v1-mini")
    # "english_vad" and any unrecognized value fall back to the pre-existing default.
    return inference.TurnDetector()


def _resolve_endpointing(agent_row: AgentModel) -> dict:
    """Maps Engine tab fields to a real EndpointingOptions dict (confirmed via
    inspect.getsource on the real installed package: mode/min_delay/max_delay/alpha, seconds not
    ms — this project's columns store milliseconds, converted here at the boundary).

    This is the SESSION-level baseline only — i.e. what's used before the agent has said
    anything turn-specific yet (the reply to the opening greeting). From the first agent
    response onward, _apply_content_aware_endpointing below overrides this per-turn on the
    active Agent instance, which the SDK resolves with priority over this session default
    (confirmed via agent_activity.py's AgentActivity.endpointing_opts property, which merges
    `session._opts.endpointing_overrides` with `self._agent._turn_handling["endpointing"]`,
    agent-level taking precedence).

    `wait_for_more_input` is deliberately no longer read here (2026-10-29) — it used to force
    "dynamic" mode, with its wide max_delay, for the ENTIRE call just to protect the rare turns
    where a caller dictates a phone number/address with pauses, so every ordinary short reply
    paid that same patience cost too. Replaced by _apply_content_aware_endpointing, which arms
    that patience only for the one turn right after the agent actually asked something
    dictation-prone. The column stays in the model/schema, unread, matching this model's
    established pattern for retired fields (see realtime_engine's own comment in
    app/models/agent.py)."""
    mode = agent_row.endpointing_mode
    if mode == "dynamic":
        return {
            "mode": "dynamic",
            "min_delay": (agent_row.endpointing_min_ms or 500) / 1000,
            "max_delay": (agent_row.endpointing_max_ms or 3000) / 1000,
        }
    return {"mode": "fixed", "min_delay": (agent_row.endpointing_timeout_ms or 500) / 1000}


# Content-aware endpointing patience (platform-wide latency fix, 2026-10-29) --------------------
#
# Real production call data (Call.session_events) showed two separate agents paying 1-3+ seconds
# of avoidable silence-wait on EVERY turn: one because it had wait_for_more_input=True (patient
# mode forced for the whole call), one because its Knowledge Base search blocked every reply (see
# the KB_TIMEOUT change in app/config.py for that half of the fix). This section fixes the first
# problem at its root: instead of a single whole-call patience setting, decide per-turn, based on
# what the agent itself just asked, whether the caller's next reply is likely to be dictated with
# pauses (a phone number, address, pincode, etc.) and therefore deserves more patience — otherwise
# use a fast, fixed wait. This is a deliberately simple, reviewable keyword match, not a model
# call: it only ever biases patience up for one turn, it never blocks or makes a decision with
# real stakes, so a false positive/negative just means one turn is a bit more/less patient than
# ideal, never a dropped or mishandled call.
_DICTATION_TRIGGER_RE = re.compile(
    r"\b("
    r"phone\s*number|mobile\s*number|contact\s*number|whatsapp\s*number|"
    r"pin\s*code|zip\s*code|postal\s*code|address|"
    r"e[-\s]?mail|date of birth|spell(?:\s+(?:it|that|your name))?|otp|"
    r"card\s*number|account\s*number|aadhaar?|pan\s*number|"
    r"reference\s*number|order\s*number|policy\s*number"
    r")\b",
    re.IGNORECASE,
)

# Fast default: most turns are short, direct answers and should get a quick, snappy reply.
_FAST_ENDPOINTING: dict = {"mode": "fixed", "min_delay": 0.4}
# Patient profile: armed only for the one turn right after a dictation-prone question. "dynamic"
# mode's real EMA-based scaling (EndpointingOptions.alpha) naturally extends the wait through
# hesitant/paused speech rather than cutting the caller off mid-number, capped well below the
# old 3.0s blanket ceiling.
_PATIENT_ENDPOINTING: dict = {"mode": "dynamic", "min_delay": 0.6, "max_delay": 2.0, "alpha": 0.9}


def _is_dictation_prone_prompt(text: str) -> bool:
    """True when `text` (something the agent just said) plausibly invites an answer that's read
    out with pauses (a phone number, address, pincode, spelled-out word, etc.) — real callers
    dictate these slowly, so the NEXT caller turn deserves more patience before the agent decides
    they're done talking."""
    return bool(_DICTATION_TRIGGER_RE.search(text or ""))


def _apply_content_aware_endpointing(session: agents.AgentSession, agent_text: str) -> None:
    """Call right after the agent finishes speaking a turn (on a real "assistant"
    conversation_item_added event). Arms the patient endpointing profile for the caller's next
    reply only when the agent's own just-spoken text plausibly invites a dictated answer;
    otherwise arms the fast profile. Every turn re-decides this independently — there's no
    persistent "patient mode" that can get stuck on.

    Mutates the currently active Agent's own turn_handling dict — the SDK's own sanctioned
    per-Agent override point, read fresh on every turn (not frozen at session construction):
    confirmed via inspect.getsource on the real installed livekit-agents==1.8.2 package,
    agent_activity.py's AgentActivity.endpointing_opts property reads
    `self._agent._turn_handling.get("endpointing")` live and merges it over the session default,
    agent-level taking precedence — exactly the mechanism EndpointingOptions' own docstring
    describes ("Missing keys inherit from the session default (at the Agent level)")."""
    profile = _PATIENT_ENDPOINTING if _is_dictation_prone_prompt(agent_text) else _FAST_ENDPOINTING
    # H17: this caller's adaptive offset is added to the profile's min_delay, then clamped to 300-900 ms (one write path, one clamp).
    # The module constants are never mutated: apply_to_profile returns a copy.
    dyn = getattr(session.current_agent, "dynamics", None)
    if dyn is not None:
        profile = dyn.apply_to_profile(profile)
    session.current_agent._turn_handling["endpointing"] = profile


def build_session(agent_row: AgentModel, vad: silero.VAD) -> agents.AgentSession:
    """`vad` must be a pre-loaded instance from worker.py's prewarm_fnc, not built here —
    `silero.VAD.load()` loads real ONNX model weights and initializes a runtime session (measured
    ~0.1-0.35s on a fast dev machine, real CPU-bound work, not I/O wait), and this function used to
    call it fresh on every single call. LiveKit's own event-loop watchdog caught this directly in
    production: real "event loop blocked for Nms ... move it to a thread or an async client"
    warnings, hundreds of ms to 1.6s+, with substantial real CPU time consumed (not idle waiting),
    across multiple worker processes in the same short window — consistent with several calls each
    paying this same fresh-load cost around the same time. Fixed by loading the VAD model once per
    worker process at prewarm time (see worker.py's prewarm()) and reusing that same instance for
    every call the process ever handles, per LiveKit's own documented pattern for expensive models.

    Every Engine-tab field is now wired (see _resolve_turn_detection/_resolve_endpointing above
    for the specific, sometimes-approximate mappings and why; Min Duration/Min Words below are
    real, independently user-set columns, not derived from anything).
    `resume_false_interruption=False` is set unconditionally, adaptive mode or
    not: a real test call previously showed "adaptive" mode misclassify an overlapping-speech
    attempt as a false interruption and RESUME the agent's original speech from where it paused
    (resume_false_interruption's own real default is True) — the transcript logged the turn as
    "Interrupted" but the agent kept talking anyway. That's why this file previously hardcoded
    mode="vad" and never offered "adaptive" at all. Now that Adaptive Interruption is a real,
    user-facing toggle, disabling resume_false_interruption is the actual fix for that failure
    mode (worst case: a false interruption stops the agent, which is a normal, safe outcome)
    rather than avoiding "adaptive" mode entirely.

    Min Duration/Min Words now come straight from agent_row's own columns (real user input from
    the Engine tab), not derived from Barge-in Sensitivity — see _sensitivity_to_interruption_
    thresholds's docstring for why that changed."""
    session_kwargs: dict = {}
    # Replaces LiveKit's default transform list, so keep its two built-in filters first (they leave
    # <expr>/[tag] markup untouched — verified), then expression tags -> vendor syntax, then the
    # number/currency normalizer. TTS input only: chat history and the stored transcript keep the
    # AI's original text (verified in generation.py).
    transforms: list = []
    expressive_mode, skip_reason = expressive.resolve_mode(agent_row)
    if getattr(agent_row, "expressive_enabled", False):
        transforms.append(expressive.make_expressive_transform(expressive_mode))  # also strips stray tags
        if expressive_mode:
            logger.info("[agent=%s] LIVEKIT_EXPRESSIVE_ACTIVE mode=%s", getattr(agent_row, "id", "?"), expressive_mode)
        else:
            logger.warning(
                "[agent=%s] LIVEKIT_EXPRESSIVE_SKIPPED reason=%s — the switch is on but this voice setup "
                "cannot use tags, so none are requested or spoken",
                getattr(agent_row, "id", "?"), skip_reason,
            )
    # H17 pronunciation lexicon: BEFORE the normaliser, so a spoken form such as "bee aitch kay" is not touched by the normaliser's own
    # whole-word dictionary. Reads the live agent's lexicon at speak time (the session does not exist yet here).
    session_holder: dict = {}
    if dyn_flags.behaviour_enabled("lexicon"):
        transforms.append(make_lexicon_transform(lambda: _live_lexicon(session_holder.get("session"))))
    if settings.tts_normalize_enabled:
        language = thinking_phrases.resolve_language(
            getattr(agent_row, "primary_language", None),
            getattr(agent_row, "languages", None),
            getattr(agent_row, "stt_language", None),
        )
        transforms.append(tts_normalizer.make_tts_transform(language))
    if transforms:
        session_kwargs["tts_text_transforms"] = ["filter_markdown", "filter_emoji", *transforms]
    if agent_row.adaptive_interruption:
        # Smart interruption: the audio detector decides at once, the words decide what happens next (app/dynamics/). The saved Min
        # Duration / Min Words are not used (the screen hides them): Sarvam sends words only after the caller stops, so a word count
        # would hold the agent back until the caller finishes the sentence.
        interruption_min_duration = settings.interrupt_min_duration_s
        interruption_min_words = 0
    else:
        interruption_min_duration = agent_row.interruption_min_duration_sec
        interruption_min_words = agent_row.interruption_min_words
    built_session = agents.AgentSession(
        vad=vad,
        **session_kwargs,
        turn_handling=agents.TurnHandlingOptions(
            turn_detection=_resolve_turn_detection(agent_row.turn_detection_model),
            endpointing=_resolve_endpointing(agent_row),
            interruption={
                "enabled": True,
                "mode": "adaptive" if agent_row.adaptive_interruption else "vad",
                "min_duration": interruption_min_duration,
                "min_words": interruption_min_words,
                "resume_false_interruption": False,
            },
        ),
    )
    session_holder["session"] = built_session
    return built_session


def build_noise_cancellation(agent_row: AgentModel) -> rtc.FrameProcessor | None:
    """Maps the Engine tab's Noise Cancellation type/level to a real audio FrameProcessor, passed
    to session.start(..., room_input_options=RoomInputOptions(noise_cancellation=...)) — not
    AgentSession itself, confirmed via inspect.signature that RoomInputOptions is where this
    attaches.

    "ai_coustics_voice_focus" is a real, confirmed plugin (livekit-plugins-ai-coustics) —
    EnhancerModel.QUAIL_L is used (the pinned package version's own documented default, "best for
    voice enhancement"). QUAIL_VF_S was used originally but failed the native core's own parameter
    validation on every real telephony call ("Failed to initialize plugin core: ... Parameter
    value is outside the acceptable range", confirmed via production worker logs, 2026-09-30, on
    literally every call, not intermittently) — that model variant isn't even mentioned in this
    package version's own README (only QUAIL_L/QUAIL_VF_L are documented), and the native core is
    built lazily from the live SIP frame's actual sample_rate/num_channels, so it most likely just
    doesn't support telephony's narrowband audio format. Billed through
    LiveKit Cloud (Auth.livekit_cloud(), that package's own documented default) — no separate
    ai-coustics API key needed since this project already has LiveKit Cloud credentials.
    VadSettings' three fields have no matching Agent Builder controls, so reasonable fixed
    defaults are used.

    "rnnoise" has no dedicated LiveKit plugin under that exact name (confirmed via a real PyPI
    lookup) — mapped to livekit-plugins-noise-cancellation's generic, vendor-unbranded NC()
    option, the closest real equivalent, though it isn't confirmed to literally be RNNoise under
    the hood.

    Returns None (no processor attached, same as before this was wired at all) on "none", on an
    unrecognized type, or if construction fails for any reason (e.g. a plugin package not
    installed in a given deployment) — noise cancellation is a real enhancement, not something
    that should be able to break call setup if misconfigured."""
    nc_type = agent_row.noise_cancellation_type
    if not nc_type or nc_type == "none":
        return None
    try:
        if nc_type == "ai_coustics_voice_focus":
            from livekit.plugins.ai_coustics import (
                AICousticsAudioEnhancer,
                Auth,
                EnhancerModel,
                ModelParameters,
                VadSettings,
            )

            level = (agent_row.noise_cancellation_level or 80) / 100
            return AICousticsAudioEnhancer(
                model=EnhancerModel.QUAIL_L,
                vad_settings=VadSettings(speech_hold_duration=0.5, sensitivity=0.5, minimum_speech_duration=0.1),
                model_parameters=ModelParameters(enhancement_level=level),
                auth=Auth.livekit_cloud(),
            )
        if nc_type == "rnnoise":
            from livekit.plugins import noise_cancellation

            return noise_cancellation.NC()
    except Exception:
        logger.exception(
            "[agent=%s] LIVEKIT_NOISE_CANCELLATION_FAILED type=%s — continuing without it", agent_row.id, nc_type
        )
    return None


def _background_audio_sources(
    agent_row: AgentModel, category: str
) -> bg_audio.AudioConfig | list[bg_audio.AudioConfig] | None:
    """Turns this agent's Background Audio configs of one category ("ambient" or "thinking") into
    the real `AudioConfig`/`BuiltinAudioClip` shapes `BackgroundAudioPlayer` expects — confirmed
    directly against the installed livekit-agents==1.8.2 package (voice/background_audio.py):
    `AudioConfig(source=BuiltinAudioClip, volume=..., probability=...)`, and either a single one or
    a list (the player itself picks by probability when more than one is given for a category).
    A config whose audioClip no longer names a real BuiltinAudioClip member (e.g. after this
    catalog changes) is silently skipped, not a crash — same pattern as every other DB-config-id
    lookup in this file."""
    configs = []
    for c in agent_row.background_audio_configs or []:
        if c.get("audioType") != category:
            continue
        try:
            clip = bg_audio.BuiltinAudioClip[c["audioClip"]]
        except KeyError:
            logger.warning(
                "[agent=%s] LIVEKIT_BACKGROUND_AUDIO_UNKNOWN_CLIP clip=%s — skipping", agent_row.id, c.get("audioClip")
            )
            continue
        configs.append(bg_audio.AudioConfig(source=clip, volume=c.get("volume", 1.0), probability=c.get("probability", 1.0)))
    if not configs:
        return None
    return configs[0] if len(configs) == 1 else configs


def build_background_audio(agent_row: AgentModel) -> bg_audio.BackgroundAudioPlayer | None:
    """Wires the Background Audio tab into a real call via LiveKit's own
    `BackgroundAudioPlayer` — confirmed as a real, purpose-built component in the installed
    package (livekit.agents.voice.background_audio), not a hand-rolled audio mixer. "ambient"
    plays continuously for the whole call; "thinking" plays only while `agent_session` reports the
    agent is composing a reply (the player subscribes to the session's own `agent_state_changed`
    event itself — this function does not need to drive that). Returns None (no player, call
    proceeds silently on this track) when no configs of either category are set, rather than
    starting a player with nothing to play."""
    ambient = _background_audio_sources(agent_row, "ambient")
    thinking = _background_audio_sources(agent_row, "thinking")
    if ambient is None and thinking is None:
        return None
    return bg_audio.BackgroundAudioPlayer(ambient_sound=ambient, thinking_sound=thinking)


def _new_event_id() -> str:
    return f"evt_{uuid.uuid4().hex[:12]}"


ERROR_FALLBACK_COOLDOWN_S = 20.0


def describe_session_error(ev) -> tuple[str, bool | None, str]:
    """(source, recoverable, short message) for a LiveKit session "error" event: source is llm, stt, tts or other."""
    err = getattr(ev, "error", None)
    kind = type(err).__name__.lower()
    source = "llm" if ("llm" in kind or "realtime" in kind) else "stt" if "stt" in kind else "tts" if "tts" in kind else "other"
    recoverable = getattr(err, "recoverable", None)
    inner = getattr(err, "error", None) or err
    return source, recoverable, " ".join(str(inner).split())[:300]


def attach_error_diagnostics(session: agents.AgentSession, call_id: uuid.UUID) -> None:
    """Logs every LLM / STT / TTS failure and, when the LLM fails for good, says something instead of going silent.

    Before this nothing in our code watched the session's "error" event: an LLM API that rejected the request (for example
    a Tool with an invalid name, a 4xx) failed every turn, the session closed itself after three such errors, and the
    caller only ever heard silence with nothing in our logs to explain it."""
    last_spoken = -ERROR_FALLBACK_COOLDOWN_S

    @session.on("error")
    def _on_error(ev) -> None:
        nonlocal last_spoken
        try:
            source, recoverable, message = describe_session_error(ev)
            logger.error("[call=%s] LIVEKIT_SESSION_ERROR source=%s recoverable=%s message=%s", call_id, source, recoverable, message)
            now = time.monotonic()
            if source == "llm" and recoverable is False and now - last_spoken >= ERROR_FALLBACK_COOLDOWN_S:
                last_spoken = now
                session.say(FALLBACK_REPLY, allow_interruptions=True)
        except Exception:
            logger.exception("[call=%s] LIVEKIT_SESSION_ERROR_HANDLER_FAILED", call_id)


def attach_call_diagnostics(
    session: agents.AgentSession,
    call_id: uuid.UUID,
    events_log: list[dict] | None = None,
    cache_stats: "LlmCacheStats | None" = None,
    usage_log: "CallUsageLog | None" = None,
    turn_latency: "TurnLatency | None" = None,
    log_heard_words: bool = False,
) -> None:
    """Logs LiveKit's own real per-stage timing and interruption-decision events for one call —
    the LiveKit-engine equivalent of the custom engine's TurnTiming (conversation_turn.py). Not
    guessed at: every event name and field here was confirmed by introspecting the real, installed
    livekit-agents package (livekit.agents.voice.events / livekit.agents.metrics) before being
    used. Call once, right after build_session(), before session.start().

    "metrics_collected" logs a deprecation warning in this SDK version (replaced by
    ChatMessage.metrics / session_usage_updated in a future release) but is still fully
    functional — confirmed it still fires with real data. Not migrated off it in this pass:
    the replacement requires re-deriving the same per-stage breakdown from a differently-shaped
    event, which is worth doing once this SDK's actual removal timeline requires it, not while
    diagnosing the real, currently-open latency/interruption bug this instrumentation exists to
    catch.

    `events_log`, when passed (2026-10-01), is additionally built up into the structured per-call
    timeline that powers the Calls tab's multi-lane Recording view (Audio/Agent/Delay/User/Events
    lanes, matching LiveKit Cloud's own session-observability page) — stored on
    Call.session_events once the call ends. Agent/User lane segments come from the real
    agent_state_changed/user_state_changed "speaking" windows (not estimated from the
    transcript), Delay lane entries from the same real metrics_collected data already logged
    above, and Events lane entries from real interruption/false-interruption signals. All
    timestamps are seconds since this function was called (i.e. call setup, before the greeting),
    using time.monotonic() so they're immune to wall-clock adjustments mid-call."""
    t0 = time.monotonic()

    def _elapsed() -> float:
        return time.monotonic() - t0

    agent_speaking_since: float | None = None
    user_speaking_since: float | None = None
    attach_error_diagnostics(session, call_id)

    if log_heard_words:
        # Debug aid for BROWSER TEST CALLS only (the worker passes True only for a test call and only when LOG_TEST_CALL_WORDS is on).
        # Shows what the speech-to-text returned, so a cut-off with no visible cause can be explained. Never used for real calls.
        @session.on("user_input_transcribed")
        def _on_heard(ev) -> None:
            try:
                if getattr(ev, "is_final", False):
                    logger.info("[call=%s] LIVEKIT_HEARD_TEST %r", call_id, (getattr(ev, "transcript", "") or "")[:200])
            except Exception:
                pass

    @session.on("metrics_collected")
    def _on_metrics(ev) -> None:
        m = ev.metrics
        kind = getattr(m, "type", type(m).__name__)
        if kind == "stt_metrics":
            logger.info("[call=%s] LIVEKIT_METRIC stt duration=%.3fs audio_duration=%.3fs", call_id, m.duration, m.audio_duration)
            data = {"duration": m.duration, "audio_duration": m.audio_duration}
        elif kind == "eou_metrics":
            logger.info(
                "[call=%s] LIVEKIT_METRIC eou end_of_utterance_delay=%.3fs transcription_delay=%.3fs "
                "on_user_turn_completed_delay=%.3fs",
                call_id, m.end_of_utterance_delay, m.transcription_delay, m.on_user_turn_completed_delay,
            )
            data = {
                "end_of_utterance_delay": m.end_of_utterance_delay,
                "transcription_delay": m.transcription_delay,
                "on_user_turn_completed_delay": m.on_user_turn_completed_delay,
            }
        elif kind == "llm_metrics":
            logger.info("[call=%s] LIVEKIT_METRIC llm ttft=%.3fs duration=%.3fs tokens_per_second=%.1f", call_id, m.ttft, m.duration, m.tokens_per_second)
            data = {"ttft": m.ttft, "duration": m.duration, "tokens_per_second": m.tokens_per_second}
            if cache_stats is not None:
                # Cached-token logging (docs: h11-prompt-caching-implementation-plan). Additive: the three keys above are
                # unchanged, and a failure here must never stop the existing metric handling.
                try:
                    info = cache_stats.record_metrics(m)
                    logger.info(cache_stats.turn_line(call_id, info))
                    data.update(
                        {
                            "model": info["model"],
                            "prompt_tokens": info["prompt_tokens"],
                            "cached_tokens": info["cached_tokens"],
                            "cache_creation_tokens": info["cache_creation_tokens"],
                        }
                    )
                except Exception:
                    logger.exception("[call=%s] LIVEKIT_LLM_CACHE_FAILED", call_id)
        elif kind == "tts_metrics":
            logger.info("[call=%s] LIVEKIT_METRIC tts ttfb=%.3fs duration=%.3fs audio_duration=%.3fs", call_id, m.ttfb, m.duration, m.audio_duration)
            data = {"ttfb": m.ttfb, "duration": m.duration, "audio_duration": m.audio_duration}
        else:
            logger.info("[call=%s] LIVEKIT_METRIC %s %s", call_id, kind, m)
            data = {}
        if usage_log is not None:
            # Every LLM, STT and TTS usage report is added to the call's totals (saved to the database at call end). The
            # CALL_USAGE_EVENT line is printed only when the collector's log_lines is on (CONSUMPTION_LOGGING_ENABLED). Additive: a
            # failure here must never stop the existing metric handling.
            try:
                usage_line = usage_log.record(call_id, m)
                if usage_line and usage_log.log_lines:
                    logger.info(usage_line)
            except Exception:
                logger.exception("[call=%s] CALL_USAGE_FAILED", call_id)
        if turn_latency is not None:
            turn_latency.feed(m)  # LATENCY_LOGGING_ENABLED: debugging blocks per turn; never raises
        if events_log is not None:
            events_log.append(
                {"id": _new_event_id(), "type": kind, "lane": "delay", "start": _elapsed(), "data": data}
            )

    @session.on("overlapping_speech")
    def _on_overlap(ev) -> None:
        logger.info(
            "[call=%s] LIVEKIT_OVERLAPPING_SPEECH is_interruption=%s detection_delay=%.3fs total_duration=%.3fs probability=%s",
            call_id, ev.is_interruption, ev.detection_delay, ev.total_duration, getattr(ev, "probability", None),
        )
        if events_log is not None:
            events_log.append(
                {
                    "id": _new_event_id(),
                    "type": "overlapping_speech",
                    "lane": "events",
                    "start": _elapsed(),
                    "data": {
                        "is_interruption": ev.is_interruption,
                        "detection_delay": ev.detection_delay,
                        "total_duration": ev.total_duration,
                        "probability": getattr(ev, "probability", None),
                    },
                }
            )

    @session.on("agent_false_interruption")
    def _on_false_interruption(ev) -> None:
        logger.warning("[call=%s] LIVEKIT_FALSE_INTERRUPTION resumed=%s message=%r", call_id, ev.resumed, ev.message)
        if events_log is not None:
            events_log.append(
                {
                    "id": _new_event_id(),
                    "type": "agent_false_interruption",
                    "lane": "events",
                    "start": _elapsed(),
                    "data": {"resumed": ev.resumed, "message": ev.message},
                }
            )

    @session.on("user_state_changed")
    def _on_user_state(ev) -> None:
        nonlocal user_speaking_since
        logger.info("[call=%s] LIVEKIT_USER_STATE %s -> %s", call_id, ev.old_state, ev.new_state)
        if events_log is None:
            return
        if ev.new_state == "speaking" and user_speaking_since is None:
            user_speaking_since = _elapsed()
        elif ev.old_state == "speaking" and user_speaking_since is not None:
            events_log.append(
                {"id": _new_event_id(), "type": "user_turn", "lane": "user", "start": user_speaking_since, "end": _elapsed()}
            )
            user_speaking_since = None

    @session.on("agent_state_changed")
    def _on_agent_state(ev) -> None:
        nonlocal agent_speaking_since
        logger.info("[call=%s] LIVEKIT_AGENT_STATE %s -> %s", call_id, ev.old_state, ev.new_state)
        if events_log is None:
            return
        if ev.new_state == "speaking" and agent_speaking_since is None:
            agent_speaking_since = _elapsed()
        elif ev.old_state == "speaking" and agent_speaking_since is not None:
            events_log.append(
                {"id": _new_event_id(), "type": "agent_turn", "lane": "agent", "start": agent_speaking_since, "end": _elapsed()}
            )
            agent_speaking_since = None

    @session.on("conversation_item_added")
    def _on_item_added(ev) -> None:
        item = ev.item
        role = getattr(item, "role", None)
        # Only chat messages have text_content. The session also emits AgentHandoff (at every start) and
        # FunctionCall / FunctionCallOutput items (whenever a tool runs); reading the attribute on those raised
        # "failed to emit event conversation_item_added" into the logs.
        text = getattr(item, "text_content", None)
        if role == "assistant" and text:
            _apply_content_aware_endpointing(session, text)
        if events_log is None:
            return
        if role not in ("user", "assistant"):
            return
        if not text:
            return
        events_log.append(
            {
                "id": getattr(item, "id", None) or _new_event_id(),
                "type": "conversation_item",
                "lane": "events",
                "start": _elapsed(),
                "data": {"role": role, "content": text},
            }
        )


def record_conversation_transcript(session: agents.AgentSession, transcript_log: list[dict]) -> None:
    """Fixes a real, confirmed gap: transcript_log was previously only ever populated with the
    single opening greeting (worker.py appended it manually right after speak_protected_greeting),
    so app/services/post_call_analysis.py — and every other consumer of a completed call's
    transcript — never saw anything the caller said, or anything the agent said after the
    greeting. Post-Call Analysis's extraction_schema fields could never be filled from real
    conversation content because there was no real conversation content to extract from.

    Fixed via the real "conversation_item_added" event (livekit.agents.voice.events.
    ConversationItemAddedEvent, confirmed against the installed livekit-agents==1.8.2 package) —
    fires once per finalized chat item, for BOTH the caller's turns and the agent's own (including
    the greeting itself, since session.say()'s default add_to_chat_ctx=True adds it to the same
    chat history this event reports on — so call this once, right after session.start(), instead
    of also hand-appending the greeting separately, or it would be double-logged).

    Filters to user/assistant roles only — an AgentHandoff item (agent-to-agent handoff, not used
    in this codebase yet) or a system-role item (e.g. the Knowledge Base context injected by
    OmniBoundAgent.on_user_turn_completed) would otherwise pollute the transcript a human/LLM
    reads back later."""

    @session.on("conversation_item_added")
    def _on_item(ev) -> None:
        item = ev.item
        role = getattr(item, "role", None)
        if role not in ("user", "assistant"):
            return
        text = item.text_content
        if role == "assistant" and text:
            text = expressive.clean_transcript(text)  # no vendor tags in the stored transcript
        if not text:
            return
        transcript_log.append({"role": role, "content": text, "ts": datetime.fromtimestamp(ev.created_at, tz=timezone.utc).isoformat()})


_TEMPLATE_PLACEHOLDER_RE = re.compile(r"\{\{[^{}]*\}\}")


def _strip_unresolved_placeholders(text: str) -> str:
    """Last-resort, deterministic safety net — not an LLM instruction, so it can't be ignored.
    UNRESOLVED_TEMPLATE_GUARDRAIL (applied via apply_known_context_vars below) only reaches the
    LLM, but agent_row.welcome_message is a static field spoken via session.say() with NO LLM in
    the loop at all when it's set — a real {{context.candidate_name}}-style placeholder left in
    that field would be read out verbatim regardless of any guardrail. Applied to whatever
    speak_protected_greeting is about to actually say, covering both that static path and an
    LLM-generated opening line that ignored the guardrail anyway."""
    cleaned = _TEMPLATE_PLACEHOLDER_RE.sub("", text)
    cleaned = re.sub(r"\s+,", ",", cleaned)  # "Hi , this" -> "Hi, this"
    cleaned = re.sub(r",\s*,", ",", cleaned)  # doubled commas from adjacent placeholders
    return re.sub(r"[ \t]{2,}", " ", cleaned).strip()


def _generate_opening_line(agent_row: AgentModel) -> str:
    """Asks the configured LLM for a dynamic opening line when the agent has no static
    welcome_message set. Uses app.services.llm_text.get_llm_provider directly — the same
    synchronous call this project's other LLM-preview features make, NOT any
    livekit-agents-specific API (AgentSession.say() just needs a plain text string up front;
    nothing here touches the LiveKit SDK at all). Now that the whole backend shares one
    dependency set (see requirements.txt), there's no import-graph reason to avoid this registry.

    Returns "" (not an exception) on total failure, so the caller can fall back to a static
    greeting."""
    from app.providers.errors import ProviderNotConfigured, ProviderUnknown
    from app.services.llm_text import get_llm_provider

    system_prompt = _apply_guardrails(agent_row.system_prompt or "", agent_row)
    system_prompt = _apply_delivery_style(system_prompt, agent_row)
    system_prompt = _apply_spoken_style(system_prompt, agent_row)
    system_prompt = expressive.apply_to_prompt(system_prompt, agent_row)
    system_prompt = apply_known_context_vars(system_prompt, None, None)

    kickoff = [
        {"role": "user", "content": "(The call has just connected. Speak your opening line now, exactly as your instructions specify.)"}
    ]

    for provider_id in (agent_row.llm_primary, agent_row.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(agent_row.tenant_id, provider_id)
            reply = provider.generate_reply(
                system_prompt=system_prompt,
                messages=kickoff,
                temperature=agent_row.temperature or 0.3,
                max_tokens=agent_row.max_tokens or 512,
            )
            if reply and reply.strip():
                return reply.strip()
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("[agent=%s] LLM provider %s not usable for opening line, trying next", agent_row.id, provider_id)
        except Exception:
            logger.exception("[agent=%s] LLM provider %s failed generating opening line", agent_row.id, provider_id)

    return ""


async def resolve_greeting_text(agent_row: AgentModel) -> str:
    """The opening line to speak: a static welcome_message wins; otherwise the LLM writes one; else a
    generic greeting. Placeholders that were never filled in are stripped."""
    greeting_text = agent_row.welcome_message
    if not greeting_text and agent_row.system_prompt:
        greeting_text = await asyncio.to_thread(_generate_opening_line, agent_row)
    greeting_text = greeting_text or "Hello, thanks for taking my call."
    return _strip_unresolved_placeholders(greeting_text)


def _agent_language_key(agent_row: AgentModel) -> str | None:
    return thinking_phrases.resolve_language(
        getattr(agent_row, "primary_language", None),
        getattr(agent_row, "languages", None),
        getattr(agent_row, "stt_language", None),
    )


async def prepare_opening_greeting(
    agent: "agents.Agent", agent_row: AgentModel, call_id: uuid.UUID
) -> tuple[str, list | None]:
    """Resolves the greeting text and, when possible, its audio ahead of time (PRD §3.43): served
    from the greeting cache for a static greeting, synthesized with the agent's own TTS otherwise.
    Returns (text, frames) — frames is None when synthesis was not possible, in which case the text
    is still spoken the normal way. Never raises past the caller's fail-open handling."""
    from app.livekit import greeting_audio

    text = await resolve_greeting_text(agent_row)
    tts = getattr(agent, "tts", None)
    if not tts or not hasattr(tts, "synthesize"):
        return text, None
    frames = await greeting_audio.prepare_greeting(
        tts,
        text,
        agent_row=agent_row,
        language=_agent_language_key(agent_row),
        cacheable=greeting_audio.is_static_greeting(agent_row.welcome_message),
        call_id=call_id,
    )
    return text, frames


async def speak_protected_greeting(
    session: agents.AgentSession,
    agent_row: AgentModel,
    call_id: uuid.UUID,
    *,
    prepared: "asyncio.Task | None" = None,
    prepared_grace_s: float = 0.0,
    on_started=None,
) -> str:
    """Plays the agent's greeting with allow_interruptions=False — the LiveKit-engine equivalent
    of the custom engine's CallSession.greeting_in_progress flag (app/routers/telephony.py),
    which disables barge-in entirely for the duration of the opening line. Returns the text
    actually spoken, for the transcript.

    Matches conversation_turn.generate_opening_line's behavior: a static welcome_message always
    wins if set; otherwise, if system_prompt is set, ask the LLM for the real opening line (see
    _generate_opening_line above) before falling back to a generic static greeting.

    `prepared` (PRD §3.43) is an already-running `prepare_opening_greeting` task. If it has finished
    (optionally after waiting at most `prepared_grace_s`, used only for cache lookups) its audio is
    played directly via `session.say(text, audio=...)`; if not, we speak normally — the pickup path
    NEVER waits on a slow synthesis.

    `on_started` (optional, no arguments) is called right before the greeting is handed to the session to play, the moment
    the worker's own part of call start is over. The worker uses it to log how long call start took (LIVEKIT_CALL_START_MS).
    An error inside it is logged and never affects the call."""
    from app.livekit import greeting_audio

    greeting_text: str | None = None
    frames: list | None = None
    if prepared is not None:
        try:
            if not prepared.done() and prepared_grace_s > 0:
                await asyncio.wait({prepared}, timeout=prepared_grace_s)
            if prepared.done() and not prepared.cancelled() and prepared.exception() is None:
                greeting_text, frames = prepared.result()
                if frames:
                    logger.info("[call=%s] LIVEKIT_GREETING_PRESYNTH_READY", call_id)
            else:
                logger.info("[call=%s] LIVEKIT_GREETING_PRESYNTH_FALLBACK not ready — speaking normally", call_id)
                # A static greeting's task may finish later and fill the cache for the next call;
                # an LLM-written one would only be regenerated, so stop it.
                if not greeting_audio.is_static_greeting(agent_row.welcome_message):
                    prepared.cancel()
        except Exception:
            logger.exception("[call=%s] LIVEKIT_GREETING_PRESYNTH_FALLBACK", call_id)
            greeting_text, frames = None, None
    if greeting_text is None:
        greeting_text = await resolve_greeting_text(agent_row)
    logger.info("[call=%s] LIVEKIT_GREETING_STARTED", call_id)
    if on_started is not None:
        try:
            on_started()
        except Exception:
            logger.exception("[call=%s] LIVEKIT_GREETING_ON_STARTED_FAILED", call_id)
    if frames:
        try:
            handle = session.say(
                greeting_text, audio=greeting_audio.frames_iter(frames), allow_interruptions=False
            )
        except Exception:
            logger.exception("[call=%s] LIVEKIT_GREETING_PRESYNTH_FALLBACK say(audio=) failed", call_id)
            handle = session.say(greeting_text, allow_interruptions=False)
    else:
        handle = session.say(greeting_text, allow_interruptions=False)
    await handle.wait_for_playout()
    logger.info("[call=%s] LIVEKIT_GREETING_DONE", call_id)
    return greeting_text


async def watch_caller_silence(
    session: agents.AgentSession,
    room: rtc.Room,
    call_id: uuid.UUID,
    silence_timeout_s: float,
    bridge: BridgeState | None = None,
) -> None:
    """LiveKit-engine port of the custom engine's caller-silence reprompt/hangup
    (app/routers/telephony.py's CALLER_SILENCE_TIMEOUT logic, app/services/call_session.py's
    listening_since/consecutive_silence_timeouts fields) — first silence timeout past
    `silence_timeout_s` (the agent's own Agent.caller_silence_timeout_s — previously a single
    hardcoded platform-wide value, app/config.py::caller_silence_timeout_s, now a real per-agent
    Agent Studio setting) speaks a reprompt; a second CONSECUTIVE one (no real speech from the
    caller in between) ends the call. Meant to run as a background task for the call's lifetime,
    started right after the greeting and cancelled in entrypoint()'s cleanup.

    "listening"/"speaking"/"away" are the real values LiveKit's user_state_changed event carries
    for this SDK version — confirmed directly from this exact worker's own production logs
    (LIVEKIT_USER_STATE listening -> speaking, etc., logged by attach_call_diagnostics above),
    not assumed from docs. The clock runs while the caller is anything other than "speaking" and
    resets to 0 the moment they actually speak, mirroring the custom engine's semantics.

    Real, confirmed bug fixed here (2026-10-01): this previously only listened to
    `user_state_changed`, never `agent_state_changed` — so the clock kept ticking through the
    ENTIRE time the agent itself was talking (speaking/thinking), since the caller's own state is
    naturally "listening" (not "speaking") the whole time they're listening to the agent. Any
    agent turn longer than `silence_timeout_s`, or several shorter ones back-to-back, silently
    pushed the elapsed time past the threshold — firing the reprompt right as/after the agent
    finished speaking, exactly as the caller was starting to respond or had just interrupted.
    Fixed by also tracking the agent's own state (LiveKit's real "initializing"/"listening"/
    "speaking"/"thinking" values, confirmed from this exact worker's own production logs): the
    clock is paused entirely while the agent is "speaking" or "thinking" (not the caller's turn
    to talk yet) and only starts counting once the agent returns to "listening" — i.e. once it's
    genuinely the caller's turn and they've gone quiet.

    Ending the call uses room.disconnect() (confirmed via direct introspection of the installed
    base `livekit` rtc package: rtc.Room.disconnect(self, *, reason=...) exists) rather than a
    Vobiz REST hangup — the custom engine's end_call_via_vobiz is unusable here since it lives
    in conversation_turn.py's heavier import graph, deliberately not pulled into this worker."""
    listening_since: float | None = time.monotonic()
    consecutive_silence_timeouts = 0
    agent_has_the_floor = False  # True while the agent is speaking/thinking — not the caller's turn

    def _on_agent_state(ev) -> None:
        nonlocal listening_since, agent_has_the_floor
        agent_has_the_floor = ev.new_state in ("speaking", "thinking")
        if agent_has_the_floor:
            listening_since = None  # pause — the caller can't be "silent" while the agent talks
        elif ev.new_state == "listening":
            listening_since = time.monotonic()  # agent just finished — give the caller a fresh window

    def _on_user_state(ev) -> None:
        nonlocal listening_since, consecutive_silence_timeouts
        if ev.new_state == "speaking":
            consecutive_silence_timeouts = 0
            listening_since = None
        elif listening_since is None and not agent_has_the_floor:
            listening_since = time.monotonic()

    session.on("agent_state_changed", _on_agent_state)
    session.on("user_state_changed", _on_user_state)

    while True:
        await asyncio.sleep(1.0)
        if bridge is not None and bridge.active:
            # A human is on the call with the caller: the caller is "silent" toward the AI because they are talking to
            # the human, and this watchdog hears only the caller. It used to reprompt ("are you still there?") and then
            # hang up the whole call. Pause entirely; the clock restarts fresh once the bridge ends.
            listening_since = time.monotonic()
            consecutive_silence_timeouts = 0
            continue
        if listening_since is None:
            continue
        if time.monotonic() - listening_since <= silence_timeout_s:
            continue

        if consecutive_silence_timeouts == 0:
            consecutive_silence_timeouts = 1
            listening_since = time.monotonic()
            logger.warning("[call=%s] LIVEKIT_CALLER_SILENCE_TIMEOUT count=1 — reprompting", call_id)
            handle = session.say("Hello, are you still there?", allow_interruptions=False)
            await handle.wait_for_playout()
        else:
            logger.warning("[call=%s] LIVEKIT_CALLER_SILENCE_TIMEOUT count=2 — ending call", call_id)
            handle = session.say("I'll end the call for now. Thank you.", allow_interruptions=False)
            await handle.wait_for_playout()
            await room.disconnect()
            return
