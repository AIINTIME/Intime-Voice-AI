"""Turn-by-turn STT -> Knowledge Base retrieval -> LLM -> TTS orchestration for a single
caller utterance. `handle_turn()` is spawned as a fire-and-forget asyncio task per finalized
utterance so buffering the next one never blocks on a slow reply.

Every external call (STT/LLM/TTS) is individually wrapped so a bad turn degrades — falls back
to the agent's configured fallback provider, then apologizes or silently skips — instead of
killing the whole call the way the earlier stub's bare re-raise did.
"""

import asyncio
import base64
import io
import logging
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
from app.services.call_session import CallSession
from app.services.kb_retrieval import search_collection

logger = logging.getLogger("conversation_turn")

TTS_PCM_SAMPLE_RATE = 24000
FALLBACK_REPLY = "Sorry, I'm having trouble right now — could you say that again?"
KB_CHUNKS_PER_COLLECTION = 3
KB_MAX_CHUNKS_IN_PROMPT = 6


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


def _transcribe(agent: Agent, wav_bytes: bytes) -> tuple[str | None, str | None]:
    """Returns (transcript, provider_id_used) — (None, None) if every configured provider failed
    or produced an empty transcript."""
    for provider_id in (agent.stt_primary, agent.stt_fallback):
        if not provider_id:
            continue
        try:
            provider = get_stt_provider(provider_id)
            text = provider.transcribe(wav_bytes, "audio/wav", agent.stt_language)
            if text and text.strip():
                return text.strip(), provider_id
            return None, None  # provider succeeded but heard nothing — not worth retrying
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("STT provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("STT provider %s failed", provider_id)
    return None, None


def _retrieve_kb_context(agent_id: uuid.UUID, query: str) -> str:
    db = SessionLocal()
    try:
        collection_ids = db.scalars(
            select(AgentKnowledgeCollection.collection_id).where(AgentKnowledgeCollection.agent_id == agent_id)
        ).all()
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


def generate_opening_line(agent: Agent) -> tuple[str, str | None]:
    """Used when a call connects and the agent has no static welcome_message set — asks the
    LLM to produce the real opening line per system_prompt (which may script exact wording,
    required language selection, etc.) instead of the generic GREETING_TEXT fallback, which
    previously played for every agent regardless of how carefully its prompt was written.
    Returns (opening_line, llm_provider_id_used) — ("", None) if every provider failed."""
    system_prompt = agent.system_prompt or ""
    if agent.guardrails:
        system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"

    # A minimal kickoff message, not a real caller turn — never added to session history,
    # just enough to prompt a chat-completion API (which requires at least one message) to
    # produce the opening line the system prompt already specifies.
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


def _generate_reply(agent: Agent, transcript: str, history: list[dict]) -> tuple[str, str | None, bool]:
    """Returns (reply, provider_id_used_or_None, degraded)."""
    kb_context = _retrieve_kb_context(agent.id, transcript)

    system_prompt = agent.system_prompt or ""
    if agent.guardrails:
        system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    if kb_context:
        system_prompt = f"{system_prompt}\n\n{kb_context}"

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
                return reply.strip(), provider_id, False
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("LLM provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("LLM provider %s failed", provider_id)

    return FALLBACK_REPLY, None, True


def synthesize_speech(agent: Agent, text: str) -> tuple[bytes | None, str | None]:
    """Returns (pcm_bytes, provider_id_used) — (None, None) if every configured TTS provider
    failed. Used both for turn replies and the call-opening welcome message."""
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


def _persist_transcript(call_id: uuid.UUID, transcript_log: list[dict]) -> None:
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if call:
            call.transcript = transcript_log
            db.commit()
    finally:
        db.close()


async def handle_turn(session: CallSession, websocket: WebSocket, pcm_bytes: bytes) -> None:
    """Runs one full STT -> KB -> LLM -> TTS turn for a finalized caller utterance. Never lets
    an exception escape — a bad turn is logged and dropped, the call stays connected."""
    if not session.agent:
        return

    session.turn_in_flight = True
    try:
        wav_bytes = _wrap_pcm_as_wav(pcm_bytes, session.inbound_sample_rate)

        transcript, stt_provider = await asyncio.to_thread(_transcribe, session.agent, wav_bytes)
        if not transcript:
            return  # false trigger or STT failure — drop the turn, don't reply, don't crash
        session.last_stt_provider = stt_provider

        session.history.append({"role": "user", "content": transcript})
        session.transcript_log.append({"role": "user", "content": transcript, "ts": now_iso()})

        reply, llm_provider, degraded = await asyncio.to_thread(
            _generate_reply, session.agent, transcript, session.history
        )
        session.last_llm_provider = llm_provider

        session.history.append({"role": "assistant", "content": reply})
        entry = {"role": "assistant", "content": reply, "ts": now_iso()}
        if degraded:
            entry["degraded"] = True
        session.transcript_log.append(entry)

        await asyncio.to_thread(_persist_transcript, session.call_id, session.transcript_log)

        audio_bytes, tts_provider = await asyncio.to_thread(synthesize_speech, session.agent, reply)
        session.last_tts_provider = tts_provider
        if audio_bytes and session.stream_id:
            session.is_agent_speaking = True
            await play_pcm(websocket, session.stream_id, audio_bytes, TTS_PCM_SAMPLE_RATE)
    except Exception:
        logger.exception("Turn processing crashed for call %s — dropping this turn, call stays connected", session.call_id)
    finally:
        session.turn_in_flight = False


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
        db.commit()
    finally:
        db.close()
