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
import functools
import logging
import re
import time
import uuid

from livekit import agents, rtc
from livekit.agents import inference
from livekit.plugins import silero

from app.config import settings
from app.livekit import provider_mapping
from app.models.agent import Agent as AgentModel
from app.services import kb_retrieval
from app.services.prompt_context import agent_has_kb, apply_known_context_vars

logger = logging.getLogger("livekit_agent_session")

KB_MAX_CHUNKS_IN_PROMPT = 5


def _apply_guardrails(system_prompt: str, agent: AgentModel) -> str:
    if agent.guardrails:
        return f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    return system_prompt


@functools.lru_cache(maxsize=256)
def _cached_kb_search_texts(query: str, top_k: int) -> tuple[str, ...]:
    """Exact-text KB cache — safe by construction: a cache miss (any query not seen verbatim
    before) always falls through to the real Pinecone search below, so a different question can
    never be answered from a stale/wrong cache entry. Only helps when the exact same question
    text recurs; for a personalized, dynamic conversation most real questions won't repeat
    verbatim, so this is a real but narrow latency shave, not a fix for the dominant per-turn
    cost (see agent_session.py's on_user_turn_completed docstring history for what those were).

    Keyed on (query, top_k) only, not agent/collection id: `kb_retrieval.search_collection`'s own
    `db`/`collection_id` parameters are already unused (everything lives in one shared Pinecone
    namespace, confirmed by reading kb_retrieval.py's own docstring) — the real dependency, the
    query text, is what's cached on. `db=None` below is safe for the same reason.
    Thread-safe: functools.lru_cache serializes concurrent access internally, and this is called
    via asyncio.to_thread, possibly from more than one in-flight call at once."""
    results = kb_retrieval.search_collection(None, uuid.UUID(int=0), query, top_k)
    return tuple(r["text"] for r in results if r.get("text"))


class OmniBoundAgent(agents.Agent):
    """A LiveKit Agent whose one addition over the plain base class is Knowledge Base grounding:
    on every completed caller turn, search the same shared Pinecone-backed KB
    (app/services/kb_retrieval.py::search_collection) the "custom" engine's
    conversation_turn.py::_retrieve_kb_context uses, and inject whatever comes back as a system
    message before the LLM runs — mirrors that function's behavior without sharing its code,
    since the two engines' turn lifecycles don't share a common call shape.

    `has_kb` is checked exactly ONCE, by the caller (see build_agent), not on every turn — same
    optimization conversation_turn.py already applies for the custom engine. For an agent with no
    KB attached (this pilot agent included), on_user_turn_completed is now a true no-op instead of
    unconditionally paying for a real OpenAI-embedding + Pinecone round-trip on every single turn.

    When a KB IS attached, the search still runs via asyncio.to_thread — LiveKit's entire voice
    pipeline (listening, interruption detection, streaming the reply) runs on one single-threaded
    event loop; a blocking network call made directly inside this async hook (as the earlier
    version of this file did, unconditionally) freezes that whole loop for the duration of the
    call — audio processing and barge-in detection included, not just this one turn's reply."""

    def __init__(self, *, instructions: str, agent_row: AgentModel, has_kb: bool, **kwargs):
        super().__init__(instructions=instructions, **kwargs)
        self._agent_row = agent_row
        self._has_kb = has_kb

    async def on_user_turn_completed(self, turn_ctx: agents.llm.ChatContext, new_message: agents.llm.ChatMessage) -> None:
        if not self._has_kb:
            return
        query = new_message.text_content
        if not query:
            return
        try:
            texts = await asyncio.wait_for(
                asyncio.to_thread(_cached_kb_search_texts, query, KB_MAX_CHUNKS_IN_PROMPT),
                timeout=settings.kb_timeout_s,
            )
        except asyncio.TimeoutError:
            logger.warning(
                "[agent=%s] LIVEKIT_KB_TIMEOUT after %.1fs — replying without KB context",
                self._agent_row.id, settings.kb_timeout_s,
            )
            return
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_KB_RETRIEVAL_FAILED", self._agent_row.id)
            return
        if not texts:
            return
        context_text = "\n\n".join(texts)
        if context_text:
            turn_ctx.add_message(role="system", content=f"Relevant knowledge base context:\n{context_text}")


def build_agent(agent_row: AgentModel, *, has_kb: bool, vad: silero.VAD) -> OmniBoundAgent:
    system_prompt = _apply_guardrails(agent_row.system_prompt or "", agent_row)
    # No Contact is loaded at LiveKit call setup today, so contact_name/contact_phone are always
    # None here — this call's real purpose is appending UNRESOLVED_TEMPLATE_GUARDRAIL, which stops
    # the LLM from reading raw {{...}} placeholders out loud instead of skipping them naturally.
    system_prompt = apply_known_context_vars(system_prompt, None, None)
    return OmniBoundAgent(
        instructions=system_prompt,
        agent_row=agent_row,
        has_kb=has_kb,
        stt=provider_mapping.build_stt(
            agent_row.stt_primary,
            agent_row.stt_fallback,
            agent_row.stt_language,
            strict=agent_row.stt_strict_language_hints,
            fallback_language=agent_row.stt_fallback_language,
            # Fixes a real, confirmed crash: some STT vendors (e.g. OpenAI) don't support
            # streaming at all, and FallbackAdapter raises at construction time unless given a
            # VAD to auto-wrap them in a StreamAdapter instead. See build_stt's own docstring.
            vad=vad,
        ),
        llm=provider_mapping.build_llm(
            agent_row.llm_primary,
            agent_row.llm_fallback,
            temperature=agent_row.temperature,
            max_tokens=agent_row.max_tokens,
            fallback_temperature=agent_row.llm_fallback_temperature,
            fallback_max_tokens=agent_row.llm_fallback_max_tokens,
        ),
        tts=provider_mapping.build_tts(
            agent_row.tts_primary_voice,
            agent_row.tts_fallback_voice,
            agent_row.tts_primary_voice_id,
            agent_row.tts_fallback_voice_id,
            speaking_rate=agent_row.tts_speaking_rate,
            temperature=agent_row.tts_temperature,
            emotions=agent_row.tts_emotions or None,
            fallback_language=agent_row.tts_fallback_language,
        ),
    )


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

    wait_for_more_input's own documented intent (see app/models/agent.py's comment) is narrower
    than what's wired here — it describes detecting mid-dictation pauses specifically (phone
    numbers, addresses) and extending the delay just for those. The real API has no such
    pattern-specific detector; "dynamic" mode's own continuous EMA-based delay scaling (see
    EndpointingOptions.alpha's docstring) is the closest real behavior that also naturally waits
    longer through hesitant/paused speech, so wait_for_more_input=True forces dynamic mode
    (overriding the explicit endpointing_mode field) as the nearest real equivalent, not a literal
    reproduction of the originally-described heuristic."""
    mode = "dynamic" if agent_row.wait_for_more_input else agent_row.endpointing_mode
    if mode == "dynamic":
        return {
            "mode": "dynamic",
            "min_delay": (agent_row.endpointing_min_ms or 500) / 1000,
            "max_delay": (agent_row.endpointing_max_ms or 3000) / 1000,
        }
    return {"mode": "fixed", "min_delay": (agent_row.endpointing_timeout_ms or 500) / 1000}


def _sensitivity_to_interruption_thresholds(sensitivity: int | None) -> tuple[float, float]:
    """Barge-in Sensitivity (0-100, Agent Builder's Engine tab) is the only interruption-
    strictness dial exposed to the user — the real API instead exposes two separate, more
    granular numbers (InterruptionOptions.min_duration/min_words). Rather than have three
    controls that could disagree, sensitivity is the sole source of truth and these two are
    derived from it: 100% (most sensitive) -> min_duration=0.2s/min_words=0 (barges in almost
    instantly); 0% (least sensitive) -> min_duration=1.5s/min_words=3 (requires a long, clear
    interruption). Linear interpolation between. Mirrors engine-tab.tsx's own copy of this exact
    formula (sensitivityToMinDuration/sensitivityToMinWords) so the UI's live preview matches
    what the call actually does."""
    frac = max(0, min(100, sensitivity if sensitivity is not None else 50)) / 100
    min_duration = round(1.5 - frac * 1.3, 2)
    min_words = round(3 - frac * 3)
    return min_duration, min_words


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

    Every Engine-tab field is now wired (see _resolve_turn_detection/_resolve_endpointing/
    _sensitivity_to_interruption_thresholds above for the specific, sometimes-approximate
    mappings and why). `resume_false_interruption=False` is set unconditionally, adaptive mode or
    not: a real test call previously showed "adaptive" mode misclassify an overlapping-speech
    attempt as a false interruption and RESUME the agent's original speech from where it paused
    (resume_false_interruption's own real default is True) — the transcript logged the turn as
    "Interrupted" but the agent kept talking anyway. That's why this file previously hardcoded
    mode="vad" and never offered "adaptive" at all. Now that Adaptive Interruption is a real,
    user-facing toggle, disabling resume_false_interruption is the actual fix for that failure
    mode (worst case: a false interruption stops the agent, which is a normal, safe outcome)
    rather than avoiding "adaptive" mode entirely."""
    min_duration, min_words = _sensitivity_to_interruption_thresholds(agent_row.barge_in_sensitivity)
    return agents.AgentSession(
        vad=vad,
        turn_handling=agents.TurnHandlingOptions(
            turn_detection=_resolve_turn_detection(agent_row.turn_detection_model),
            endpointing=_resolve_endpointing(agent_row),
            interruption={
                "enabled": True,
                "mode": "adaptive" if agent_row.adaptive_interruption else "vad",
                "min_duration": min_duration,
                "min_words": min_words,
                "resume_false_interruption": False,
            },
        ),
    )


def build_noise_cancellation(agent_row: AgentModel) -> rtc.FrameProcessor | None:
    """Maps the Engine tab's Noise Cancellation type/level to a real audio FrameProcessor, passed
    to session.start(..., room_input_options=RoomInputOptions(noise_cancellation=...)) — not
    AgentSession itself, confirmed via inspect.signature that RoomInputOptions is where this
    attaches.

    "ai_coustics_voice_focus" is a real, confirmed plugin (livekit-plugins-ai-coustics) —
    EnhancerModel.QUAIL_VF_S is used (the "VF" = Voice Focus variant, matching this option's own
    name, and the "S"/small variant for lower real-time latency over the "L" one). Billed through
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
                model=EnhancerModel.QUAIL_VF_S,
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


def attach_call_diagnostics(session: agents.AgentSession, call_id: uuid.UUID) -> None:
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
    catch."""

    @session.on("metrics_collected")
    def _on_metrics(ev) -> None:
        m = ev.metrics
        kind = getattr(m, "type", type(m).__name__)
        if kind == "stt_metrics":
            logger.info("[call=%s] LIVEKIT_METRIC stt duration=%.3fs audio_duration=%.3fs", call_id, m.duration, m.audio_duration)
        elif kind == "eou_metrics":
            logger.info(
                "[call=%s] LIVEKIT_METRIC eou end_of_utterance_delay=%.3fs transcription_delay=%.3fs "
                "on_user_turn_completed_delay=%.3fs",
                call_id, m.end_of_utterance_delay, m.transcription_delay, m.on_user_turn_completed_delay,
            )
        elif kind == "llm_metrics":
            logger.info("[call=%s] LIVEKIT_METRIC llm ttft=%.3fs duration=%.3fs tokens_per_second=%.1f", call_id, m.ttft, m.duration, m.tokens_per_second)
        elif kind == "tts_metrics":
            logger.info("[call=%s] LIVEKIT_METRIC tts ttfb=%.3fs duration=%.3fs audio_duration=%.3fs", call_id, m.ttfb, m.duration, m.audio_duration)
        else:
            logger.info("[call=%s] LIVEKIT_METRIC %s %s", call_id, kind, m)

    @session.on("overlapping_speech")
    def _on_overlap(ev) -> None:
        logger.info(
            "[call=%s] LIVEKIT_OVERLAPPING_SPEECH is_interruption=%s detection_delay=%.3fs total_duration=%.3fs probability=%s",
            call_id, ev.is_interruption, ev.detection_delay, ev.total_duration, getattr(ev, "probability", None),
        )

    @session.on("agent_false_interruption")
    def _on_false_interruption(ev) -> None:
        logger.warning("[call=%s] LIVEKIT_FALSE_INTERRUPTION resumed=%s message=%r", call_id, ev.resumed, ev.message)

    @session.on("user_state_changed")
    def _on_user_state(ev) -> None:
        logger.info("[call=%s] LIVEKIT_USER_STATE %s -> %s", call_id, ev.old_state, ev.new_state)

    @session.on("agent_state_changed")
    def _on_agent_state(ev) -> None:
        logger.info("[call=%s] LIVEKIT_AGENT_STATE %s -> %s", call_id, ev.old_state, ev.new_state)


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
    welcome_message set. Uses app.providers.llm.registry.get_llm_provider directly — the same
    synchronous call this project's other LLM-preview features make, NOT any
    livekit-agents-specific API (AgentSession.say() just needs a plain text string up front;
    nothing here touches the LiveKit SDK at all). Now that the whole backend shares one
    dependency set (see requirements.txt), there's no import-graph reason to avoid this registry.

    Returns "" (not an exception) on total failure, so the caller can fall back to a static
    greeting."""
    from app.providers.errors import ProviderNotConfigured, ProviderUnknown
    from app.providers.llm.registry import get_llm_provider

    system_prompt = _apply_guardrails(agent_row.system_prompt or "", agent_row)
    system_prompt = apply_known_context_vars(system_prompt, None, None)

    kickoff = [
        {"role": "user", "content": "(The call has just connected. Speak your opening line now, exactly as your instructions specify.)"}
    ]

    for provider_id in (agent_row.llm_primary, agent_row.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(provider_id)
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


async def speak_protected_greeting(session: agents.AgentSession, agent_row: AgentModel, call_id: uuid.UUID) -> str:
    """Plays the agent's greeting with allow_interruptions=False — the LiveKit-engine equivalent
    of the custom engine's CallSession.greeting_in_progress flag (app/routers/telephony.py),
    which disables barge-in entirely for the duration of the opening line. Returns the text
    actually spoken, for the transcript.

    Matches conversation_turn.generate_opening_line's behavior: a static welcome_message always
    wins if set; otherwise, if system_prompt is set, ask the LLM for the real opening line (see
    _generate_opening_line above) before falling back to a generic static greeting."""
    greeting_text = agent_row.welcome_message
    if not greeting_text and agent_row.system_prompt:
        greeting_text = await asyncio.to_thread(_generate_opening_line, agent_row)
    greeting_text = greeting_text or "Hello, thanks for taking my call."
    greeting_text = _strip_unresolved_placeholders(greeting_text)
    logger.info("[call=%s] LIVEKIT_GREETING_STARTED", call_id)
    handle = session.say(greeting_text, allow_interruptions=False)
    await handle.wait_for_playout()
    logger.info("[call=%s] LIVEKIT_GREETING_DONE", call_id)
    return greeting_text


async def watch_caller_silence(session: agents.AgentSession, room: rtc.Room, call_id: uuid.UUID) -> None:
    """LiveKit-engine port of the custom engine's caller-silence reprompt/hangup
    (app/routers/telephony.py's CALLER_SILENCE_TIMEOUT logic, app/services/call_session.py's
    listening_since/consecutive_silence_timeouts fields) — first silence timeout past
    settings.caller_silence_timeout_s speaks a reprompt; a second CONSECUTIVE one (no real
    speech from the caller in between) ends the call. Meant to run as a background task for the
    call's lifetime, started right after the greeting and cancelled in entrypoint()'s cleanup.

    "listening"/"speaking"/"away" are the real values LiveKit's user_state_changed event carries
    for this SDK version — confirmed directly from this exact worker's own production logs
    (LIVEKIT_USER_STATE listening -> speaking, etc., logged by attach_call_diagnostics above),
    not assumed from docs. The clock runs while the caller is anything other than "speaking" and
    resets to 0 the moment they actually speak, mirroring the custom engine's semantics.

    Ending the call uses room.disconnect() (confirmed via direct introspection of the installed
    base `livekit` rtc package: rtc.Room.disconnect(self, *, reason=...) exists) rather than a
    Vobiz REST hangup — the custom engine's end_call_via_vobiz is unusable here since it lives
    in conversation_turn.py's heavier import graph, deliberately not pulled into this worker."""
    listening_since: float | None = time.monotonic()
    consecutive_silence_timeouts = 0

    def _on_user_state(ev) -> None:
        nonlocal listening_since, consecutive_silence_timeouts
        if ev.new_state == "speaking":
            consecutive_silence_timeouts = 0
            listening_since = None
        elif listening_since is None:
            listening_since = time.monotonic()

    session.on("user_state_changed", _on_user_state)

    while True:
        await asyncio.sleep(1.0)
        if listening_since is None:
            continue
        if time.monotonic() - listening_since <= settings.caller_silence_timeout_s:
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
