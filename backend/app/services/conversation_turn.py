"""Turn-by-turn STT -> Knowledge Base retrieval -> LLM -> TTS orchestration for a single
caller utterance. `handle_turn()` is spawned as a fire-and-forget asyncio task per finalized
utterance so buffering the next one never blocks on a slow reply.

The LLM and TTS stages run as a streaming, overlapped pipeline (LLM tokens are sentence-chunked
and handed to TTS as soon as a chunk is ready, and TTS audio is played as soon as each chunk is
synthesized) rather than each stage fully completing before the next starts — this is what cuts
voice-to-voice latency versus the earlier fully-sequential-batch version. STT and KB retrieval
remain single blocking calls: true streaming STT (partial transcripts while the caller is still
talking) is not available from the current OpenAI/Sarvam integrations, which are batch REST
endpoints, not a streaming session — see the module docstring note in app/providers/stt/base.py
and the PRD for why that's a separate, larger integration, not a small change here.

Every external call (STT/LLM/TTS) is individually wrapped so a bad turn degrades — falls back
to the agent's configured fallback provider, then apologizes or silently skips — instead of
killing the whole call the way the earlier stub's bare re-raise did. A confirmed barge-in
cancels the whole in-flight turn (see handle_turn's CancelledError handling) so LLM/TTS
generation and further outbound audio actually stop, not just a client-side "please stop" hint.
"""

import asyncio
import base64
import io
import logging
import time
import uuid
import wave
from collections.abc import AsyncIterator
from datetime import datetime, timezone

from fastapi import WebSocket
from sqlalchemy import select

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.knowledge import AgentKnowledgeBase
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.registry import get_llm_provider
from app.providers.stt import registry as stt_registry
from app.providers.stt.registry import get_stt_provider
from app.providers.tts.registry import get_tts_provider
from app.services import post_call_analysis, vector_store, vobiz
from app.services.call_session import CallSession, CallState, transition_state

logger = logging.getLogger("conversation_turn")

TTS_PCM_SAMPLE_RATE = settings.tts_output_sample_rate
FALLBACK_REPLY = "Sorry, I'm having trouble right now — could you say that again?"
KB_CHUNKS_PER_COLLECTION = 3
KB_MAX_CHUNKS_IN_PROMPT = 6

# Sentence-chunking heuristic for streaming LLM text into TTS-sized pieces: flush on a
# terminal-punctuation boundary, or after this many characters with none (avoids stalling
# TTS behind one very long unpunctuated clause).
SENTENCE_END_CHARS = (".", "!", "?", "\n")
MAX_CHUNK_CHARS_WITHOUT_PUNCTUATION = 180
# A sentence-end boundary shorter than this is NOT flushed on its own — it's merged with the
# following sentence(s) instead. Each chunk is a separate sequential TTS API round-trip
# (~1-2s), so a 3-short-sentence reply was costing 3 round-trips back to back; batching short
# sentences together cuts that to 1-2 calls per turn for typical replies, at the cost of a
# slightly larger (still capped by MAX_CHUNK_CHARS_WITHOUT_PUNCTUATION) first chunk.
MIN_CHUNK_CHARS_FOR_FLUSH = 120


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _wrap_pcm_as_wav(pcm_bytes: bytes, sample_rate: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


# Scripts written for a more capable platform (this one was ported from ReachALL) assume a
# templating engine that fills in {{context.candidate_name}}-style placeholders before the LLM
# ever sees the prompt. No such engine exists here — that's a real, larger feature (tool-calling,
# per-call context variables, webhook automation) explicitly out of scope for now. This is a
# narrow, deliberate exception: the two placeholders below are already known before the call
# starts (they're just the linked Contact's name/phone), so substituting them is safe and cheap.
# Everything else ({{selected_date}}, {{wbjee_rank}}, etc.) is only known mid-call and stays
# unresolved — the guardrail appended below stops those from being read aloud as raw syntax.
UNRESOLVED_TEMPLATE_GUARDRAIL = (
    "\n\nIMPORTANT: if any instruction above still contains a placeholder written like "
    "{{something}} that has not been replaced with a real value, do not say that placeholder "
    "text out loud under any circumstances. Skip that detail naturally instead — for example, "
    "use a generic greeting with no name rather than reading raw template syntax."
)

# Mitigates a real observed bug: when replying in Hindi/Bengali or code-switching between
# languages, the LLM sometimes transliterates English proper nouns into the local script (e.g.
# "Haldia" -> "हल्त्या"), which sounds broken when spoken. This is a heuristic guardrail, not a
# guarantee — the durable fix is the agent's own system prompt being explicit about this, which
# is client content we don't edit on their behalf.
PROPER_NOUN_SCRIPT_GUARDRAIL = (
    "\n\nIMPORTANT: proper nouns — institute names, company names, product names, and people's "
    "names — must always be spoken in their original Latin-script spelling, even when the rest "
    "of your reply is in Hindi, Bengali, or any other language or code-switched mix. Never "
    "transliterate a proper noun into a different script."
)


def _apply_known_context_vars(system_prompt: str, contact_name: str | None, contact_phone: str | None) -> str:
    if contact_name:
        system_prompt = system_prompt.replace("{{context.candidate_name}}", contact_name)
    if contact_phone:
        system_prompt = system_prompt.replace("{{context.caller_number}}", contact_phone)
    return system_prompt + UNRESOLVED_TEMPLATE_GUARDRAIL + PROPER_NOUN_SCRIPT_GUARDRAIL


class TurnTiming:
    """Per-turn stage timestamps (monotonic seconds) for measuring voice-to-voice latency.
    Serialized onto the assistant transcript entry (see handle_turn) so timing data is
    queryable per call via the existing `Call.transcript` column — no schema migration needed
    to get this instrumentation in place."""

    def __init__(self, endpoint_fired_at: float):
        self.endpoint_fired_at = endpoint_fired_at
        self.stt_final_at: float | None = None
        self.kb_retrieval_done_at: float | None = None
        self.llm_first_token_at: float | None = None
        self.llm_complete_at: float | None = None
        self.tts_first_byte_at: float | None = None
        self.tts_playback_started_at: float | None = None

    def _ms_since_start(self, ts: float | None) -> float | None:
        return round((ts - self.endpoint_fired_at) * 1000, 1) if ts is not None else None

    def voice_to_voice_latency_ms(self) -> float | None:
        """The number that actually matters: time from the caller finishing talking to the
        agent's reply audio starting to play."""
        return self._ms_since_start(self.tts_playback_started_at)

    def to_dict(self) -> dict:
        return {
            "sttFinalMs": self._ms_since_start(self.stt_final_at),
            "kbRetrievalDoneMs": self._ms_since_start(self.kb_retrieval_done_at),
            "llmFirstTokenMs": self._ms_since_start(self.llm_first_token_at),
            "llmCompleteMs": self._ms_since_start(self.llm_complete_at),
            "ttsFirstByteMs": self._ms_since_start(self.tts_first_byte_at),
            "ttsPlaybackStartedMs": self._ms_since_start(self.tts_playback_started_at),
            "voiceToVoiceLatencyMs": self.voice_to_voice_latency_ms(),
        }


def _transcribe(agent: Agent, wav_bytes: bytes, call_id: uuid.UUID | None = None) -> tuple[str | None, str | None]:
    """Returns (transcript, provider_id_used) — (None, None) if every configured provider failed
    or produced an empty transcript. Single blocking call — see module docstring on why this
    isn't (yet) a streaming call the way LLM/TTS are below."""
    for provider_id in (agent.stt_primary, agent.stt_fallback):
        if not provider_id:
            continue
        try:
            provider = get_stt_provider(provider_id)
            text = provider.transcribe(wav_bytes, "audio/wav", agent.stt_language)
            if text and text.strip():
                logger.info(
                    "[call=%s] STT_SUCCESS provider=%s%s",
                    call_id, provider_id, f" text={text.strip()!r}" if settings.log_stt_transcripts else "",
                )
                return text.strip(), provider_id
            # An empty result isn't necessarily "caller was silent" — it can also mean this
            # provider's integration is broken (wrong key, format mismatch, etc.) and it just
            # didn't raise. Treating those the same used to mean the fallback provider never
            # got a real chance on the exact same audio. Try the next one before giving up.
            logger.warning("[call=%s] STT_EMPTY provider=%s, trying next", call_id, provider_id)
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("[call=%s] STT_FAILED provider=%s not usable, trying next", call_id, provider_id)
        except Exception:
            logger.exception("[call=%s] STT_FAILED provider=%s, trying next", call_id, provider_id)
    return None, None


async def _stt_stream_audio_gen(queue: "asyncio.Queue[bytes | None]") -> AsyncIterator[bytes]:
    while True:
        chunk = await queue.get()
        if chunk is None:
            return
        yield chunk


async def _stt_stream_consumer(
    provider, audio_gen: AsyncIterator[bytes], language: str | None, sample_rate: int, finals: list, call_id: uuid.UUID
) -> None:
    """Drains a realtime transcribe_stream() in the background as audio arrives, appending each
    final segment to `finals` (shared with the CallSession) as it's produced. Never raises — a
    failed/unsupported stream just leaves `finals` short or empty, and handle_turn's existing
    batch _transcribe() runs on the complete audio exactly as it does today."""
    try:
        async for text, is_final in provider.transcribe_stream(audio_gen, "audio/pcm", language, sample_rate):
            if is_final and text and text.strip():
                finals.append(text.strip())
    except asyncio.CancelledError:
        raise
    except Exception:
        logger.exception("[call=%s] STT_STREAM_FAILED provider=%s", call_id, getattr(provider, "id", "?"))


def maybe_start_stt_stream(session: "CallSession", agent: Agent) -> None:
    """Called the moment an utterance starts (both a fresh one and a barge-in restart). If the
    agent's primary STT provider has genuine realtime streaming support (catalog "streaming":
    True — see app/providers/stt/registry.py), start feeding audio into it right now instead of
    waiting for the caller to finish talking, so the transcript is already complete (or seconds
    from it) by the time VAD fires "endpoint" in telephony.py, instead of only starting STT then.

    A no-op — and therefore zero behavior change — for any agent whose primary STT provider is
    batch-only (OpenAI, Sarvam, Google today): handle_turn's existing single blocking
    _transcribe() call remains the only path for those, exactly as before this change."""
    if session.stt_stream_task is not None:
        return  # already streaming this utterance
    provider_id = agent.stt_primary
    if not provider_id or not stt_registry.CATALOG.get(provider_id, {}).get("streaming"):
        return
    try:
        provider = stt_registry.get_stt_provider(provider_id)
    except (ProviderNotConfigured, ProviderUnknown):
        return
    queue: "asyncio.Queue[bytes | None]" = asyncio.Queue()
    finals: list[str] = []
    session.stt_stream_queue = queue
    session.stt_stream_finals = finals
    session.stt_stream_provider_id = provider_id
    session.stt_stream_task = asyncio.create_task(
        _stt_stream_consumer(
            provider,
            _stt_stream_audio_gen(queue),
            agent.stt_language,
            session.inbound_sample_rate,
            finals,
            session.call_id,
        )
    )


def feed_stt_stream(session: "CallSession", frame_bytes: bytes) -> None:
    """Pushes one inbound audio frame into the in-flight STT stream, if any is active for the
    current utterance. Safe to call unconditionally on every frame — a no-op when no stream was
    started (batch-only provider)."""
    if session.stt_stream_queue is not None:
        session.stt_stream_queue.put_nowait(frame_bytes)


def cancel_stt_stream(session: "CallSession") -> None:
    """Discards an in-flight stream without waiting for a transcript — used when buffered audio
    is being thrown away outright (e.g. stray pre-greeting noise), not finalized into a turn."""
    task = session.stt_stream_task
    if task is not None and not task.done():
        task.cancel()
    session.stt_stream_task = None
    session.stt_stream_queue = None
    session.stt_stream_provider_id = None
    session.stt_stream_finals = []


async def finish_stt_stream(session: "CallSession", call_id: uuid.UUID) -> tuple[str | None, str | None]:
    """Signals end-of-audio to the in-flight stream (if any) for the utterance that just ended,
    waits for it to finish, and returns (transcript, provider_id) built from its final segments.
    Returns (None, None) when no stream was active — the caller (handle_turn) treats that
    exactly like today's "nothing transcribed yet" case and runs the normal blocking
    _transcribe() fallback on the complete audio, so a stream that never started, failed, or
    produced nothing costs nothing beyond the wasted realtime attempt itself."""
    queue = session.stt_stream_queue
    task = session.stt_stream_task
    provider_id = session.stt_stream_provider_id
    finals = session.stt_stream_finals
    session.stt_stream_task = None
    session.stt_stream_queue = None
    session.stt_stream_provider_id = None
    session.stt_stream_finals = []
    if queue is None or task is None:
        return None, None
    queue.put_nowait(None)
    try:
        await asyncio.wait_for(task, timeout=settings.stt_timeout_s)
    except asyncio.TimeoutError:
        logger.warning("[call=%s] STT_STREAM_DRAIN_TIMEOUT provider=%s", call_id, provider_id)
        task.cancel()
    except Exception:
        pass
    text = " ".join(finals).strip()
    if not text:
        return None, None
    return text, provider_id


def _agent_has_kb(agent_id: uuid.UUID, call_id: uuid.UUID | None = None) -> bool:
    """Single blocking existence check — does this agent have *any* Knowledge Base collection
    attached at all? Split out from the actual retrieval so a live call can check this once per
    call (see CallSession.has_kb) instead of once per turn: for an agent with no KB attached
    (the common case), that's a wasted Postgres round-trip on every single turn otherwise."""
    db = SessionLocal()
    try:
        return (
            db.scalar(
                select(AgentKnowledgeBase.collection_id)
                .where(AgentKnowledgeBase.agent_id == agent_id)
                .limit(1)
            )
            is not None
        )
    except Exception:
        logger.exception("[call=%s] KB collection lookup failed for agent %s — assuming no KB", call_id, agent_id)
        return False
    finally:
        db.close()


def _retrieve_kb_context(query: str, call_id: uuid.UUID | None = None) -> tuple[str, int]:
    """Returns (prompt_context, chunk_count). Assumes the caller has already confirmed (and
    cached, per-call) that the agent has a KB attached — see _agent_has_kb — this only does the
    actual vector search, which genuinely can't run before the query text (the caller's
    transcribed utterance) is known.

    Only makes a single retrieval call — not one per attached collection. That per-collection
    loop made sense against pgvector (each collection was a genuinely separate, filtered
    search), but Pinecone retrieval today has no per-collection isolation (everything lives in
    one shared namespace, see app/services/vector_store.py) — looping would just re-run the
    identical query multiple times, risking duplicate chunks in the prompt and wasting a real
    network round-trip per extra collection on the voice-to-voice latency path."""
    try:
        results = vector_store.search(query, top_k=KB_MAX_CHUNKS_IN_PROMPT)
    except Exception:
        logger.exception("[call=%s] KB retrieval failed", call_id)
        return "", 0

    chunks = [r["text"] for r in results]
    if not chunks:
        return "", 0
    return "Relevant context from the knowledge base:\n" + "\n---\n".join(chunks), len(chunks)


def retrieve_kb_context_for_agent(agent_id: uuid.UUID, query: str, call_id: uuid.UUID | None = None) -> tuple[str, int]:
    """Convenience wrapper for single-shot, non-latency-critical callers (e.g. the Test Agent
    chat) that have no per-call CallSession.has_kb to reuse — checks + retrieves in one call."""
    if not _agent_has_kb(agent_id, call_id):
        return "", 0
    return _retrieve_kb_context(query, call_id)


def generate_opening_line(
    agent: Agent, contact_name: str | None = None, contact_phone: str | None = None
) -> tuple[str, str | None]:
    """Used when a call connects and the agent has no static welcome_message set — asks the
    LLM to produce the real opening line per system_prompt (which may script exact wording,
    required language selection, etc.) instead of the generic GREETING_TEXT fallback. Kept as a
    single blocking call (not streamed) — it's short, said once per call, and not on the
    voice-to-voice latency path the way in-conversation turns are.
    Returns (opening_line, llm_provider_id_used) — ("", None) if every provider failed."""
    system_prompt = agent.system_prompt or ""
    if agent.guardrails:
        system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    system_prompt = _apply_known_context_vars(system_prompt, contact_name, contact_phone)

    kickoff = [
        {"role": "user", "content": "(The call has just connected. Speak your opening line now, exactly as your instructions specify.)"}
    ]

    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(provider_id)
            reply = provider.generate_reply(
                system_prompt=system_prompt,
                messages=kickoff,
                temperature=agent.temperature or 0.3,
                max_tokens=agent.max_tokens or 512,
            )
            if reply and reply.strip():
                return reply.strip(), provider_id
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("LLM provider %s not usable for opening line, trying next", provider_id)
        except Exception:
            logger.exception("LLM provider %s failed generating opening line", provider_id)

    return "", None


def generate_test_reply(agent: Agent, user_message: str, history: list[dict]) -> tuple[str, str | None]:
    """Non-streaming single reply generation for the Test Agent chat (app/routers/agents.py) —
    a plain HTTP request/response, not a live call, so there's no latency reason to stream here.
    Builds the exact same system prompt (guardrails + Knowledge Base grounding) as the real
    call loop, just via each provider's synchronous generate_reply(). Returns (reply,
    provider_id_used) — (FALLBACK_REPLY, None) if every configured provider failed."""
    kb_context, _kb_chunk_count = retrieve_kb_context_for_agent(agent.id, user_message)
    system_prompt = agent.system_prompt or ""
    if agent.guardrails:
        system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    if kb_context:
        system_prompt = f"{system_prompt}\n\n{kb_context}"
    system_prompt = _apply_known_context_vars(system_prompt, None, None)

    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(provider_id)
            reply = provider.generate_reply(
                system_prompt=system_prompt,
                messages=history,
                temperature=agent.temperature or 0.3,
                max_tokens=agent.max_tokens or 512,
            )
            if reply and reply.strip():
                return reply.strip(), provider_id
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("LLM provider %s not usable for test chat, trying next", provider_id)
        except Exception:
            logger.exception("LLM provider %s failed for test chat", provider_id)

    return FALLBACK_REPLY, None


def synthesize_speech(agent: Agent, text: str) -> tuple[bytes | None, str | None]:
    """Non-streaming synthesize — still used for the call-opening greeting (one short clip,
    not on the in-conversation latency path)."""
    for provider_id, voice_id in (
        (agent.tts_primary_voice, agent.tts_primary_voice_id),
        (agent.tts_fallback_voice, agent.tts_fallback_voice_id),
    ):
        if not provider_id:
            continue
        try:
            provider = get_tts_provider(provider_id)
            audio_bytes, _content_type = provider.synthesize(text, voice=voice_id, output_format="pcm")
            return audio_bytes, provider_id
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("TTS provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("TTS provider %s failed", provider_id)
    return None, None


def _pcm_duration_s(pcm_bytes: bytes, sample_rate: int) -> float:
    """Real-world playback duration of a 16-bit mono linear-PCM ("audio/x-l16") chunk — the
    format every playAudio frame in this file uses. 2 bytes/sample, one channel."""
    return len(pcm_bytes) / (2 * sample_rate) if sample_rate else 0.0


def _mark_agent_audio_sent(session: CallSession, pcm_bytes: bytes, sample_rate: int) -> None:
    """Stamps both when this chunk was sent AND how long its audio actually takes to finish
    playing on the caller's line. Chunks play back-to-back on one audio channel (never
    concurrently), so agent_audio_playing_until accumulates from whichever is later: "now" or
    the still-in-the-future end of whatever was queued before this chunk."""
    now = time.monotonic()
    session.last_agent_audio_sent_at = now
    start = max(now, session.agent_audio_playing_until or now)
    session.agent_audio_playing_until = start + _pcm_duration_s(pcm_bytes, sample_rate)


async def play_pcm(websocket: WebSocket, stream_id: str, pcm_bytes: bytes, sample_rate: int) -> None:
    payload = base64.b64encode(pcm_bytes).decode("ascii")
    await websocket.send_json(
        {
            "event": "playAudio",
            "streamId": stream_id,
            "media": {"contentType": "audio/x-l16", "sampleRate": sample_rate, "payload": payload},
        }
    )


async def speak_recovery_message(
    session: CallSession, websocket: WebSocket, agent: Agent, text: str, checkpoint_name: str
) -> None:
    """Deterministic, non-LLM spoken recovery line — STT total failure, LLM/caller-silence
    reprompt/end, etc. Always goes through TTS + a checkpoint (never just appended to the
    transcript) so the call can never silently drop back to LISTENING before the caller actually
    heard it; if even this TTS attempt fails, that's logged but not chased further (this IS
    already the fallback path)."""
    audio_bytes, tts_provider = await asyncio.to_thread(synthesize_speech, agent, text)
    if audio_bytes:
        session.is_agent_speaking = True
        _mark_agent_audio_sent(session, audio_bytes, TTS_PCM_SAMPLE_RATE)
        session.pending_checkpoint_name = checkpoint_name
        session.pending_checkpoint_started_at = time.monotonic()
        await play_pcm(websocket, session.stream_id, audio_bytes, TTS_PCM_SAMPLE_RATE)
        await websocket.send_json({"event": "checkpoint", "streamId": session.stream_id, "name": checkpoint_name})
        session.last_tts_provider = tts_provider
        logger.info("[call=%s] CHECKPOINT_SENT name=%s (recovery message)", session.call_id, checkpoint_name)
    else:
        logger.error("[call=%s] recovery message TTS also failed — nothing spoken for %r", session.call_id, checkpoint_name)
    session.transcript_log.append({"role": "assistant", "content": text, "ts": now_iso(), "degraded": True})


def end_call_via_vobiz(session: CallSession) -> None:
    """Actually hangs up the phone call via Vobiz's REST API — needed because the Stream verb
    sets keepCallAlive="true" (see telephony.py answer_webhook), so closing our WebSocket alone
    does NOT end the call, only the streaming. Falls back to a logged no-op (the caller then just
    stays connected until they hang up themselves) if the call's Vobiz id was never captured."""
    if not session.vobiz_call_uuid:
        logger.warning(
            "[call=%s] no vobiz_call_uuid known — cannot hang up via REST; relying on the caller/"
            "Vobiz side to end the call eventually",
            session.call_id,
        )
        return
    try:
        vobiz.hangup_call(session.vobiz_call_uuid)
        logger.info("[call=%s] VOBIZ_HANGUP_SENT", session.call_id)
    except Exception:
        logger.exception("[call=%s] VOBIZ_HANGUP_FAILED", session.call_id)


def _persist_transcript(call_id: uuid.UUID, transcript_log: list[dict]) -> None:
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if call:
            call.transcript = transcript_log
            db.commit()
    finally:
        db.close()


def _sentence_chunks(buffer: str, flush_all: bool = False) -> tuple[list[str], str]:
    """Splits `buffer` into complete sentence-ish chunks ready for TTS, returning
    (chunks_ready, remaining_unflushed_text). With flush_all=True (end of LLM stream), whatever
    text is left over is returned as one final chunk too.

    A sentence-end boundary only flushes if the chunk built so far has reached
    MIN_CHUNK_CHARS_FOR_FLUSH — short sentences keep accumulating into the same chunk instead of
    each becoming their own TTS call, up to the MAX_CHUNK_CHARS_WITHOUT_PUNCTUATION hard cap."""
    chunks: list[str] = []
    remaining = buffer
    while True:
        cut = -1
        for i, ch in enumerate(remaining):
            if i >= MAX_CHUNK_CHARS_WITHOUT_PUNCTUATION:
                cut = i + 1
                break
            if ch in SENTENCE_END_CHARS and i + 1 >= MIN_CHUNK_CHARS_FOR_FLUSH:
                cut = i + 1
                break
        if cut == -1:
            break
        chunk = remaining[:cut].strip()
        remaining = remaining[cut:]
        if chunk:
            chunks.append(chunk)
    if flush_all and remaining.strip():
        chunks.append(remaining.strip())
        remaining = ""
    return chunks, remaining


async def _stream_llm_reply(agent: Agent, system_prompt: str, history: list[dict], timing: TurnTiming, call_id: uuid.UUID):
    """Async generator over (delta_text, provider_id) from the agent's primary/then-fallback
    LLM. Clean fallback (try the next provider from scratch) only if the failing provider
    produced zero output yet — once some text has been generated and possibly already spoken,
    restarting with a different provider would sound broken (repeated/incoherent), so a
    mid-stream failure after partial output just ends the stream there instead.

    Each provider gets an overall budget of settings.llm_timeout_s (orchestration-level, not
    relying on the provider SDK's own default) — driven manually via anext()/wait_for rather than
    wrapping the whole `async for` in one wait_for, since a streaming generator can't be bounded
    by a single outer timeout without losing everything already received."""
    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        produced_any = False
        deadline = time.monotonic() + settings.llm_timeout_s
        agen = None
        try:
            provider = get_llm_provider(provider_id)
            agen = provider.generate_reply_stream(
                system_prompt=system_prompt,
                messages=history,
                temperature=agent.temperature or 0.3,
                max_tokens=agent.max_tokens or 512,
            )
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError
                try:
                    delta = await asyncio.wait_for(agen.__anext__(), timeout=remaining)
                except StopAsyncIteration:
                    break
                if not produced_any:
                    timing.llm_first_token_at = time.monotonic()
                    produced_any = True
                    logger.info("[call=%s] LLM_FIRST_TOKEN provider=%s", call_id, provider_id)
                yield delta, provider_id
            timing.llm_complete_at = time.monotonic()
            logger.info("[call=%s] LLM_COMPLETE provider=%s", call_id, provider_id)
            return
        except (asyncio.TimeoutError, TimeoutError):
            logger.warning(
                "[call=%s] LLM_TIMEOUT provider=%s after %.1fs%s",
                call_id, provider_id, settings.llm_timeout_s, " (had partial output, stopping here)" if produced_any else ", trying next",
            )
            if agen is not None:
                await agen.aclose()
            if produced_any:
                return
        except (ProviderNotConfigured, ProviderUnknown):
            if produced_any:
                return
            logger.warning("[call=%s] LLM provider %s not usable, trying next", call_id, provider_id)
        except Exception:
            if produced_any:
                logger.exception("[call=%s] LLM provider %s failed mid-stream after partial output — stopping here", call_id, provider_id)
                return
            logger.exception("[call=%s] LLM provider %s failed before producing output, trying next", call_id, provider_id)
    logger.warning("[call=%s] LLM_EMPTY — no provider produced any output", call_id)
    return


async def _llm_producer(
    agent: Agent,
    system_prompt: str,
    history: list[dict],
    timing: TurnTiming,
    text_chunk_queue: asyncio.Queue,
    llm_provider_holder: list,
    full_reply_holder: list,
    call_id: uuid.UUID,
) -> None:
    buffer = ""
    async for delta, provider_id in _stream_llm_reply(agent, system_prompt, history, timing, call_id):
        llm_provider_holder[0] = provider_id
        buffer += delta
        full_reply_holder[0] += delta
        chunks, buffer = _sentence_chunks(buffer)
        for chunk in chunks:
            await text_chunk_queue.put(chunk)
    chunks, buffer = _sentence_chunks(buffer, flush_all=True)
    for chunk in chunks:
        await text_chunk_queue.put(chunk)
    if timing.llm_complete_at is None:
        timing.llm_complete_at = time.monotonic()
    if not full_reply_holder[0].strip():
        logger.warning("[call=%s] LLM_EMPTY_RESPONSE_FALLBACK", call_id)
    await text_chunk_queue.put(None)


async def _stream_tts_for_chunks(
    agent: Agent,
    text_chunk_queue: asyncio.Queue,
    audio_queue: asyncio.Queue,
    timing: TurnTiming,
    tts_provider_holder: list,
    spoken_text_holder: list,
    tts_any_audio_holder: list,
    call_id: uuid.UUID,
) -> None:
    """Consumes text chunks (sentinel None = LLM done) and pushes synthesized PCM byte chunks
    (sentinel None = done) onto audio_queue. `spoken_text_holder` is updated as each chunk
    starts synthesis — by the time chunk N is being spoken, chunks 1..N-1 are already queued/
    playing, so this is a close approximation of "what the caller has actually heard so far",
    used to record an accurate partial reply if a barge-in cancels the turn mid-way.
    `tts_any_audio_holder[0]` becomes True the moment ANY chunk in the turn actually produces
    audio — used by handle_turn to detect total TTS failure (LLM replied, but nothing could be
    spoken) distinctly from an empty LLM reply."""
    logger.info("[call=%s] TTS_STARTED", call_id)
    while True:
        chunk = await text_chunk_queue.get()
        if chunk is None:
            break
        spoken_text_holder[0] = f"{spoken_text_holder[0]} {chunk}".strip()

        produced = False
        for provider_id, voice_id in (
            (agent.tts_primary_voice, agent.tts_primary_voice_id),
            (agent.tts_fallback_voice, agent.tts_fallback_voice_id),
        ):
            if not provider_id:
                continue
            deadline = time.monotonic() + settings.tts_timeout_s
            agen = None
            try:
                provider = get_tts_provider(provider_id)
                agen = provider.synthesize_stream(chunk, voice=voice_id, output_format="pcm")
                while True:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise TimeoutError
                    try:
                        audio_bytes = await asyncio.wait_for(agen.__anext__(), timeout=remaining)
                    except StopAsyncIteration:
                        break
                    if timing.tts_first_byte_at is None:
                        timing.tts_first_byte_at = time.monotonic()
                        logger.info("[call=%s] TTS_FIRST_AUDIO provider=%s", call_id, provider_id)
                    await audio_queue.put(audio_bytes)
                    produced = True
                    tts_any_audio_holder[0] = True
                if produced:
                    tts_provider_holder[0] = provider_id
                    break
            except (asyncio.TimeoutError, TimeoutError):
                logger.warning("[call=%s] TTS_TIMEOUT provider=%s after %.1fs, trying next", call_id, provider_id, settings.tts_timeout_s)
                if agen is not None:
                    await agen.aclose()
            except (ProviderNotConfigured, ProviderUnknown):
                logger.warning("[call=%s] TTS_FAILED provider=%s not usable, trying next", call_id, provider_id)
            except Exception:
                logger.exception("[call=%s] TTS_FAILED provider=%s, trying next", call_id, provider_id)
        # If nothing was produced for this chunk, it's silently skipped — that sentence goes
        # unspoken rather than crashing the turn, consistent with the rest of this module. If
        # NO chunk in the whole turn produces audio, handle_turn treats that as total TTS failure.
    logger.info("[call=%s] TTS_COMPLETE any_audio=%s", call_id, tts_any_audio_holder[0])
    await audio_queue.put(None)


async def _playback_consumer(websocket: WebSocket, session: CallSession, audio_queue: asyncio.Queue, timing: TurnTiming) -> None:
    first = True
    while True:
        pcm_chunk = await audio_queue.get()
        if pcm_chunk is None:
            break
        if first:
            timing.tts_playback_started_at = time.monotonic()
            first = False
            transition_state(session, CallState.AGENT_SPEAKING)
        session.is_agent_speaking = True
        _mark_agent_audio_sent(session, pcm_chunk, TTS_PCM_SAMPLE_RATE)
        try:
            await play_pcm(websocket, session.stream_id, pcm_chunk, TTS_PCM_SAMPLE_RATE)
        except Exception:
            # A dead/broken socket mid-playback shouldn't wipe out an already-generated reply —
            # log and stop playback here; handle_turn's caller-side persistence still records
            # whatever spoken_text_holder accumulated up to this point.
            logger.exception("Playback send failed for call %s — stopping this turn's audio", session.call_id)
            return


STT_RETRY_MESSAGE = "Sorry, I didn't catch that clearly. Could you please repeat?"


async def handle_turn(session: CallSession, websocket: WebSocket, pcm_bytes: bytes) -> None:
    """Runs one STT -> KB -> streaming-LLM -> streaming-TTS turn for a finalized caller
    utterance. Never lets an unexpected exception escape — a bad turn is logged and dropped,
    the call stays connected. A CancelledError (barge-in) cancels the in-flight LLM/TTS/
    playback tasks and records whatever had actually been spoken so far as an interrupted turn.

    Every path that ends with something having been spoken (recovery message or a normal reply)
    leaves is_agent_speaking=True with a pending checkpoint name set — clearing it back to
    LISTENING is telephony.py's job, driven by the matching playedStream (or its timeout
    fallback), not this function. That's what makes a completed turn's *actual playback* on the
    Vobiz side (not just "we finished sending bytes") the source of truth for when to listen
    again."""
    if not session.agent:
        return

    session.turn_in_flight = True
    session.turn_counter += 1
    turn_no = session.turn_counter
    call_id = session.call_id
    transition_state(session, CallState.STT_PROCESSING)
    timing = TurnTiming(endpoint_fired_at=time.monotonic())
    agent = session.agent
    llm_provider_holder: list = [None]
    tts_provider_holder: list = [None]
    full_reply_holder: list = [""]
    spoken_text_holder: list = [""]
    tts_any_audio_holder: list = [False]
    llm_task = tts_task = playback_task = None
    user_turn_recorded = False

    try:
        logger.info("[call=%s] STT_STARTED", call_id)
        # Realtime path: if audio was already being streamed into a provider as the caller
        # spoke (see maybe_start_stt_stream/feed_stt_stream in telephony.py), drain it first —
        # the transcript should already be complete or seconds old, not just starting. Falls
        # through to the exact same blocking batch call as before for any agent whose STT
        # provider is batch-only, or if the stream produced nothing usable.
        transcript, stt_provider = await finish_stt_stream(session, call_id)
        if transcript:
            logger.info(
                "[call=%s] STT_STREAM_SUCCESS provider=%s%s",
                call_id, stt_provider, f" text={transcript!r}" if settings.log_stt_transcripts else "",
            )
            timing.stt_final_at = time.monotonic()
        else:
            wav_bytes = _wrap_pcm_as_wav(pcm_bytes, session.inbound_sample_rate)
            try:
                # NOTE: asyncio.wait_for bounds how long we WAIT for the thread, it can't kill the
                # underlying blocking HTTP call already in flight — acceptable for this
                # stabilization phase; the point is the turn itself never waits past stt_timeout_s.
                transcript, stt_provider = await asyncio.wait_for(
                    asyncio.to_thread(_transcribe, agent, wav_bytes, call_id), timeout=settings.stt_timeout_s
                )
            except asyncio.TimeoutError:
                logger.warning("[call=%s] STT_TIMEOUT after %.1fs", call_id, settings.stt_timeout_s)
                await speak_recovery_message(session, websocket, agent, STT_RETRY_MESSAGE, f"turn_{turn_no}_stt_timeout_done")
                return
            timing.stt_final_at = time.monotonic()
            if not transcript:
                logger.warning("[call=%s] STT_TOTAL_FAILURE", call_id)
                await speak_recovery_message(session, websocket, agent, STT_RETRY_MESSAGE, f"turn_{turn_no}_stt_retry_done")
                return
        session.last_stt_provider = stt_provider

        session.history.append({"role": "user", "content": transcript})
        session.transcript_log.append({"role": "user", "content": transcript, "ts": now_iso()})
        user_turn_recorded = True

        transition_state(session, CallState.KB_PROCESSING)
        logger.info("[call=%s] KB_STARTED", call_id)
        if session.has_kb is None:
            session.has_kb = await asyncio.to_thread(_agent_has_kb, agent.id, call_id)
        if session.has_kb:
            kb_context, kb_chunk_count = await asyncio.to_thread(_retrieve_kb_context, transcript, call_id)
        else:
            kb_context, kb_chunk_count = "", 0
        timing.kb_retrieval_done_at = time.monotonic()
        logger.info("[call=%s] KB_COMPLETE count=%s", call_id, kb_chunk_count)

        system_prompt = agent.system_prompt or ""
        if agent.guardrails:
            system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
        if kb_context:
            system_prompt = f"{system_prompt}\n\n{kb_context}"
        system_prompt = _apply_known_context_vars(system_prompt, session.contact_name, session.contact_phone)

        text_chunk_queue: asyncio.Queue = asyncio.Queue()
        audio_queue: asyncio.Queue = asyncio.Queue()

        transition_state(session, CallState.LLM_PROCESSING)
        logger.info("[call=%s] LLM_STARTED", call_id)
        llm_task = asyncio.create_task(
            _llm_producer(agent, system_prompt, session.history, timing, text_chunk_queue, llm_provider_holder, full_reply_holder, call_id)
        )
        tts_task = asyncio.create_task(
            _stream_tts_for_chunks(
                agent, text_chunk_queue, audio_queue, timing, tts_provider_holder, spoken_text_holder, tts_any_audio_holder, call_id
            )
        )
        playback_task = asyncio.create_task(_playback_consumer(websocket, session, audio_queue, timing))
        # session.current_turn_task is already set to this exact task by the dispatcher in
        # telephony.py, at creation time — not (re-)assigned here, so a disconnect during the
        # earlier STT/KB stages above can also find and cancel it, not just from this point on.

        try:
            await asyncio.wait_for(asyncio.gather(llm_task, tts_task, playback_task), timeout=settings.turn_timeout_s)
        except asyncio.TimeoutError:
            logger.warning("[call=%s] TURN_TIMEOUT after %.1fs — cancelling turn", call_id, settings.turn_timeout_s)
            for t in (llm_task, tts_task, playback_task):
                if t is not None and not t.done():
                    t.cancel()

        reply_text = spoken_text_holder[0].strip() or full_reply_holder[0].strip()
        degraded = not reply_text
        session.last_llm_provider = llm_provider_holder[0]
        session.last_tts_provider = tts_provider_holder[0]
        session.history.append({"role": "assistant", "content": reply_text or FALLBACK_REPLY})

        if degraded:
            # LLM produced nothing at all (both providers empty/failed/timed out) — speak the
            # deterministic fallback instead of only writing it to the transcript.
            await speak_recovery_message(session, websocket, agent, FALLBACK_REPLY, f"turn_{turn_no}_fallback_done")
        elif not tts_any_audio_holder[0]:
            # LLM replied with real text, but every TTS provider failed to synthesize any of it —
            # a total TTS failure, not an empty-reply case. Nothing more can be spoken (that's
            # exactly what just failed), so log it, mark the call, and actually end it rather
            # than leaving the caller connected to dead air for the rest of the call.
            logger.error("[call=%s] TTS_TOTAL_FAILURE", call_id)
            session.transcript_log.append(
                {"role": "assistant", "content": reply_text, "ts": now_iso(), "timing": timing.to_dict(), "tts_failed": True}
            )
            await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)
            session.force_failed_disposition = True
            transition_state(session, CallState.ENDING)
            await asyncio.to_thread(end_call_via_vobiz, session)
            try:
                await websocket.close()
            except Exception:
                pass
            return
        else:
            session.transcript_log.append(
                {"role": "assistant", "content": reply_text, "ts": now_iso(), "timing": timing.to_dict()}
            )
            await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)
            # Real audio was sent — wait for Vobiz to actually confirm playback (or the
            # playback-checkpoint timeout fallback in telephony.py) before resuming LISTENING,
            # rather than assuming "queue empty" already means "caller heard it".
            session.pending_checkpoint_name = f"turn_{turn_no}_done"
            session.pending_checkpoint_started_at = time.monotonic()
            await websocket.send_json(
                {"event": "checkpoint", "streamId": session.stream_id, "name": f"turn_{turn_no}_done"}
            )
            logger.info("[call=%s] CHECKPOINT_SENT name=turn_%s_done", call_id, turn_no)
            logger.info("[call=%s] Turn latency: %s", call_id, timing.to_dict())

    except asyncio.CancelledError:
        for t in (llm_task, tts_task, playback_task):
            if t is not None and not t.done():
                t.cancel()
        reply_text = spoken_text_holder[0].strip() or full_reply_holder[0].strip()
        if reply_text:
            session.last_llm_provider = llm_provider_holder[0] or session.last_llm_provider
            session.last_tts_provider = tts_provider_holder[0] or session.last_tts_provider
            session.history.append({"role": "assistant", "content": reply_text})
            session.transcript_log.append(
                {"role": "assistant", "content": reply_text, "ts": now_iso(), "interrupted": True, "timing": timing.to_dict()}
            )
            await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)
        logger.info("[call=%s] Turn interrupted by barge-in (said: %r)", call_id, reply_text[:80])
    except Exception:
        logger.exception("[call=%s] Turn processing crashed", call_id)
        for t in (llm_task, tts_task, playback_task):
            if t is not None and not t.done():
                t.cancel()
        if user_turn_recorded:
            # The caller's turn was already transcribed and logged — going completely silent
            # from here reads as a dead/broken call. Best-effort: speak the fallback line so the
            # call stays conversational and the incident is visible in Call.transcript.
            try:
                await speak_recovery_message(session, websocket, agent, FALLBACK_REPLY, f"turn_{turn_no}_crash_done")
                await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)
            except Exception:
                logger.exception("[call=%s] Fallback reply after crash also failed", call_id)
    finally:
        session.turn_in_flight = False
        session.current_turn_task = None


def finalize_call(call_id: uuid.UUID, session: CallSession) -> None:
    """Called once on WebSocketDisconnect (or any other exit from the WS loop) — writes final
    transcript, duration, disposition, and which providers actually ended up handling the call
    (useful for debugging fallbacks). This is also the mechanism that frees the single-active-
    call slot (app/services/call_guard.py checks disposition == "in_progress"), so a failure to
    commit here is caught and logged rather than left to raise — see the acceptance criteria in
    the stabilization plan: the slot must still eventually be reclaimed by call_guard's stale-call
    reaper even if this commit itself keeps failing."""
    logger.info("[call=%s] FINALIZE_CALL_STARTED", call_id)
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if not call:
            logger.warning("[call=%s] FINALIZE_CALL: no matching Call row found", call_id)
            return
        now = datetime.now(timezone.utc)
        call.ended_at = now
        started = call.started_at
        if started is not None:
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            call.duration_sec = max(0, int((now - started).total_seconds()))
        if session.force_failed_disposition:
            call.disposition = "failed"
        else:
            call.disposition = "completed" if session.transcript_log else "no_answer"
        call.transcript = session.transcript_log
        if session.last_stt_provider:
            call.stt_provider = session.last_stt_provider
        if session.last_llm_provider:
            call.llm_provider = session.last_llm_provider
        if session.last_tts_provider:
            call.tts_provider = session.last_tts_provider

        if session.agent:
            try:
                call.extracted_data = post_call_analysis.extract_post_call_fields(session.agent, session.transcript_log)
            except Exception:
                # Never let a broken extraction pass block the call from finalizing correctly —
                # the transcript/duration/disposition above are the durable record regardless.
                logger.exception("[call=%s] Post-call extraction crashed", call_id)

        try:
            db.commit()
            logger.info("[call=%s] FINALIZE_CALL_COMPLETE disposition=%s", call_id, call.disposition)
        except Exception:
            db.rollback()
            logger.exception("[call=%s] FINALIZE_CALL_FAILED", call_id)
    finally:
        db.close()
