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
import audioop
import base64
import io
import logging
import time
import uuid
import wave
from datetime import datetime, timezone

from fastapi import WebSocket
from sqlalchemy import select

from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.knowledge import AgentKnowledgeCollection
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.registry import get_llm_provider
from app.providers.stt.registry import get_stt_provider
from app.providers.tts.registry import get_tts_provider
from app.services import post_call_analysis
from app.services.call_session import CallSession
from app.services.kb_retrieval import search_collection

logger = logging.getLogger("conversation_turn")

TTS_PCM_SAMPLE_RATE = 24000
FALLBACK_REPLY = "Sorry, I'm having trouble right now — could you say that again?"
KB_CHUNKS_PER_COLLECTION = 3
KB_MAX_CHUNKS_IN_PROMPT = 6

# Sentence-chunking heuristic for streaming LLM text into TTS-sized pieces: flush on a
# terminal-punctuation boundary, or after this many characters with none (avoids stalling
# TTS behind one very long unpunctuated clause).
SENTENCE_END_CHARS = (".", "!", "?", "\n")
MAX_CHUNK_CHARS_WITHOUT_PUNCTUATION = 180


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


def _transcribe(agent: Agent, wav_bytes: bytes) -> tuple[str | None, str | None]:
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
                return text.strip(), provider_id
            # An empty result isn't necessarily "caller was silent" — it can also mean this
            # provider's integration is broken (wrong key, format mismatch, etc.) and it just
            # didn't raise. Treating those the same used to mean the fallback provider never
            # got a real chance on the exact same audio. Try the next one before giving up.
            logger.warning("STT provider %s returned an empty transcript, trying next", provider_id)
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("STT provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("STT provider %s failed, trying next", provider_id)
    return None, None


def _retrieve_kb_context(agent_id: uuid.UUID, query: str) -> str:
    db = SessionLocal()
    try:
        try:
            collection_ids = db.scalars(
                select(AgentKnowledgeCollection.collection_id).where(AgentKnowledgeCollection.agent_id == agent_id)
            ).all()
        except Exception:
            logger.exception("KB collection lookup failed for agent %s — skipping KB grounding this turn", agent_id)
            return ""
        if not collection_ids:
            return ""

        chunks: list[str] = []
        for collection_id in collection_ids:
            try:
                results = search_collection(db, collection_id, query, top_k=KB_CHUNKS_PER_COLLECTION)
                chunks.extend(r["text"] for r in results)
            except Exception:
                logger.exception("KB retrieval failed for collection %s", collection_id)

        if not chunks:
            return ""
        return "Relevant context from the knowledge base:\n" + "\n---\n".join(chunks[:KB_MAX_CHUNKS_IN_PROMPT])
    finally:
        db.close()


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
    kb_context = _retrieve_kb_context(agent.id, user_message)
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
    for provider_id in (agent.tts_primary_voice, agent.tts_fallback_voice):
        if not provider_id:
            continue
        try:
            provider = get_tts_provider(provider_id)
            audio_bytes, _content_type = provider.synthesize(text, voice=None, output_format="pcm")
            return audio_bytes, provider_id
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("TTS provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("TTS provider %s failed", provider_id)
    return None, None


async def play_pcm(websocket: WebSocket, stream_id: str, pcm_bytes: bytes, sample_rate: int) -> None:
    payload = base64.b64encode(pcm_bytes).decode("ascii")
    await websocket.send_json(
        {
            "event": "playAudio",
            "streamId": stream_id,
            "media": {"contentType": "audio/x-l16", "sampleRate": sample_rate, "payload": payload},
        }
    )


# Cap on how much resampled reference audio we keep buffered for AEC — bounds memory/CPU on a
# long uninterrupted agent turn. ~1s at typical inbound rates (8-16kHz, 16-bit mono) is 16-32KB,
# comfortably more than the canceller's filter_length actually needs to look back.
_MAX_REFERENCE_BUFFER_BYTES = 32_000


def buffer_reference_audio(session: CallSession, pcm_bytes: bytes, source_sample_rate: int) -> None:
    """Feeds a copy of outbound audio we just sent into session.reference_buffer, resampled down
    to the call's inbound rate, so app/routers/telephony.py's AEC stage has a same-rate "what did
    we just say" signal to cancel out of the inbound mic stream. Best-effort: a resample failure
    here must never break call audio, so it's swallowed and just skips buffering this chunk."""
    if not pcm_bytes or session.inbound_sample_rate == source_sample_rate == 0:
        return
    try:
        if source_sample_rate != session.inbound_sample_rate:
            resampled, _ = audioop.ratecv(pcm_bytes, 2, 1, source_sample_rate, session.inbound_sample_rate, None)
        else:
            resampled = pcm_bytes
        session.reference_buffer.extend(resampled)
        overflow = len(session.reference_buffer) - _MAX_REFERENCE_BUFFER_BYTES
        if overflow > 0:
            del session.reference_buffer[:overflow]
    except Exception:
        logger.exception("Failed to buffer reference audio for AEC on call %s", session.call_id)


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
    text is left over is returned as one final chunk too."""
    chunks: list[str] = []
    remaining = buffer
    while True:
        cut = -1
        for i, ch in enumerate(remaining):
            if ch in SENTENCE_END_CHARS:
                cut = i + 1
                break
            if i >= MAX_CHUNK_CHARS_WITHOUT_PUNCTUATION:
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


async def _stream_llm_reply(agent: Agent, system_prompt: str, history: list[dict], timing: TurnTiming):
    """Async generator over (delta_text, provider_id) from the agent's primary/then-fallback
    LLM. Clean fallback (try the next provider from scratch) only if the failing provider
    produced zero output yet — once some text has been generated and possibly already spoken,
    restarting with a different provider would sound broken (repeated/incoherent), so a
    mid-stream failure after partial output just ends the stream there instead."""
    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        produced_any = False
        try:
            provider = get_llm_provider(provider_id)
            async for delta in provider.generate_reply_stream(
                system_prompt=system_prompt,
                messages=history,
                temperature=agent.temperature or 0.3,
                max_tokens=agent.max_tokens or 512,
            ):
                if not produced_any:
                    timing.llm_first_token_at = time.monotonic()
                    produced_any = True
                yield delta, provider_id
            return
        except (ProviderNotConfigured, ProviderUnknown):
            if produced_any:
                return
            logger.warning("LLM provider %s not usable, trying next", provider_id)
        except Exception:
            if produced_any:
                logger.exception("LLM provider %s failed mid-stream after partial output — stopping here", provider_id)
                return
            logger.exception("LLM provider %s failed before producing output, trying next", provider_id)
    return


async def _llm_producer(
    agent: Agent,
    system_prompt: str,
    history: list[dict],
    timing: TurnTiming,
    text_chunk_queue: asyncio.Queue,
    llm_provider_holder: list,
    full_reply_holder: list,
) -> None:
    buffer = ""
    async for delta, provider_id in _stream_llm_reply(agent, system_prompt, history, timing):
        llm_provider_holder[0] = provider_id
        buffer += delta
        full_reply_holder[0] += delta
        chunks, buffer = _sentence_chunks(buffer)
        for chunk in chunks:
            await text_chunk_queue.put(chunk)
    chunks, buffer = _sentence_chunks(buffer, flush_all=True)
    for chunk in chunks:
        await text_chunk_queue.put(chunk)
    timing.llm_complete_at = time.monotonic()
    await text_chunk_queue.put(None)


async def _stream_tts_for_chunks(
    agent: Agent,
    text_chunk_queue: asyncio.Queue,
    audio_queue: asyncio.Queue,
    timing: TurnTiming,
    tts_provider_holder: list,
    spoken_text_holder: list,
) -> None:
    """Consumes text chunks (sentinel None = LLM done) and pushes synthesized PCM byte chunks
    (sentinel None = done) onto audio_queue. `spoken_text_holder` is updated as each chunk
    starts synthesis — by the time chunk N is being spoken, chunks 1..N-1 are already queued/
    playing, so this is a close approximation of "what the caller has actually heard so far",
    used to record an accurate partial reply if a barge-in cancels the turn mid-way."""
    while True:
        chunk = await text_chunk_queue.get()
        if chunk is None:
            break
        spoken_text_holder[0] = f"{spoken_text_holder[0]} {chunk}".strip()

        produced = False
        for provider_id in (agent.tts_primary_voice, agent.tts_fallback_voice):
            if not provider_id:
                continue
            try:
                provider = get_tts_provider(provider_id)
                async for audio_bytes in provider.synthesize_stream(chunk, voice=None, output_format="pcm"):
                    if timing.tts_first_byte_at is None:
                        timing.tts_first_byte_at = time.monotonic()
                    await audio_queue.put(audio_bytes)
                    produced = True
                if produced:
                    tts_provider_holder[0] = provider_id
                    break
            except (ProviderNotConfigured, ProviderUnknown):
                logger.warning("TTS provider %s not usable, trying next", provider_id)
            except Exception:
                logger.exception("TTS provider %s failed, trying next", provider_id)
        # If nothing was produced for this chunk, it's silently skipped — that sentence goes
        # unspoken rather than crashing the turn, consistent with the rest of this module.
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
        session.is_agent_speaking = True
        session.last_agent_audio_sent_at = time.monotonic()
        buffer_reference_audio(session, pcm_chunk, TTS_PCM_SAMPLE_RATE)
        try:
            await play_pcm(websocket, session.stream_id, pcm_chunk, TTS_PCM_SAMPLE_RATE)
        except Exception:
            # A dead/broken socket mid-playback shouldn't wipe out an already-generated reply —
            # log and stop playback here; handle_turn's caller-side persistence still records
            # whatever spoken_text_holder accumulated up to this point.
            logger.exception("Playback send failed for call %s — stopping this turn's audio", session.call_id)
            return


async def handle_turn(session: CallSession, websocket: WebSocket, pcm_bytes: bytes) -> None:
    """Runs one STT -> KB -> streaming-LLM -> streaming-TTS turn for a finalized caller
    utterance. Never lets an unexpected exception escape — a bad turn is logged and dropped,
    the call stays connected. A CancelledError (barge-in) cancels the in-flight LLM/TTS/
    playback tasks and records whatever had actually been spoken so far as an interrupted turn."""
    if not session.agent:
        return

    session.turn_in_flight = True
    timing = TurnTiming(endpoint_fired_at=time.monotonic())
    agent = session.agent
    llm_provider_holder: list = [None]
    tts_provider_holder: list = [None]
    full_reply_holder: list = [""]
    spoken_text_holder: list = [""]
    llm_task = tts_task = playback_task = None
    user_turn_recorded = False

    try:
        wav_bytes = _wrap_pcm_as_wav(pcm_bytes, session.inbound_sample_rate)
        transcript, stt_provider = await asyncio.to_thread(_transcribe, agent, wav_bytes)
        timing.stt_final_at = time.monotonic()
        if not transcript:
            return  # false trigger or STT failure — drop the turn, don't reply, don't crash
        session.last_stt_provider = stt_provider

        session.history.append({"role": "user", "content": transcript})
        session.transcript_log.append({"role": "user", "content": transcript, "ts": now_iso()})
        user_turn_recorded = True

        kb_context = await asyncio.to_thread(_retrieve_kb_context, agent.id, transcript)
        timing.kb_retrieval_done_at = time.monotonic()

        system_prompt = agent.system_prompt or ""
        if agent.guardrails:
            system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
        if kb_context:
            system_prompt = f"{system_prompt}\n\n{kb_context}"
        system_prompt = _apply_known_context_vars(system_prompt, session.contact_name, session.contact_phone)

        text_chunk_queue: asyncio.Queue = asyncio.Queue()
        audio_queue: asyncio.Queue = asyncio.Queue()

        llm_task = asyncio.create_task(
            _llm_producer(agent, system_prompt, session.history, timing, text_chunk_queue, llm_provider_holder, full_reply_holder)
        )
        tts_task = asyncio.create_task(
            _stream_tts_for_chunks(agent, text_chunk_queue, audio_queue, timing, tts_provider_holder, spoken_text_holder)
        )
        playback_task = asyncio.create_task(_playback_consumer(websocket, session, audio_queue, timing))
        session.current_turn_task = asyncio.current_task()

        await asyncio.gather(llm_task, tts_task, playback_task)

        reply_text = spoken_text_holder[0].strip() or full_reply_holder[0].strip()
        degraded = not reply_text
        if degraded:
            reply_text = FALLBACK_REPLY
        session.last_llm_provider = llm_provider_holder[0]
        session.last_tts_provider = tts_provider_holder[0]

        session.history.append({"role": "assistant", "content": reply_text})
        entry = {"role": "assistant", "content": reply_text, "ts": now_iso(), "timing": timing.to_dict()}
        if degraded:
            entry["degraded"] = True
        session.transcript_log.append(entry)

        await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)
        logger.info("Turn latency (call %s): %s", session.call_id, timing.to_dict())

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
        logger.info("Turn interrupted by barge-in for call %s (said: %r)", session.call_id, reply_text[:80])
    except Exception:
        logger.exception("Turn processing crashed for call %s", session.call_id)
        for t in (llm_task, tts_task, playback_task):
            if t is not None and not t.done():
                t.cancel()
        if user_turn_recorded:
            # The caller's turn was already transcribed and logged — going completely silent
            # from here reads as a dead/broken call. Best-effort: speak the fallback line and
            # record a degraded transcript entry so the call stays conversational and the
            # incident is visible in Call.transcript, instead of just a server-side log line.
            try:
                audio_bytes, tts_provider = await asyncio.to_thread(synthesize_speech, agent, FALLBACK_REPLY)
                if audio_bytes:
                    session.is_agent_speaking = True
                    session.last_agent_audio_sent_at = time.monotonic()
                    buffer_reference_audio(session, audio_bytes, TTS_PCM_SAMPLE_RATE)
                    await play_pcm(websocket, session.stream_id, audio_bytes, TTS_PCM_SAMPLE_RATE)
                    session.last_tts_provider = tts_provider
                session.history.append({"role": "assistant", "content": FALLBACK_REPLY})
                session.transcript_log.append(
                    {"role": "assistant", "content": FALLBACK_REPLY, "ts": now_iso(), "degraded": True, "error": True}
                )
                await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)
            except Exception:
                logger.exception("Fallback reply after crash also failed for call %s", session.call_id)
    finally:
        session.turn_in_flight = False
        session.is_agent_speaking = False
        session.current_turn_task = None


def finalize_call(call_id: uuid.UUID, session: CallSession) -> None:
    """Called once on WebSocketDisconnect — writes final transcript, duration, disposition,
    and which providers actually ended up handling the call (useful for debugging fallbacks)."""
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if not call:
            return
        now = datetime.now(timezone.utc)
        call.ended_at = now
        started = call.started_at
        if started is not None:
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            call.duration_sec = max(0, int((now - started).total_seconds()))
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
                logger.exception("Post-call extraction crashed for call %s", call_id)

        db.commit()
    finally:
        db.close()
