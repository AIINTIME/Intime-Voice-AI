"""Instant pickup: pre-synthesized greeting audio (PRD §3.43).

Today the agent only starts turning its opening line into speech after the call connects, so the
callee hears a ~1 s gap ("Hello? Hello?"). This module:
  * synthesizes the greeting with the agent's OWN TTS (same provider, voice, pinned model and
    tuning as a live call) into audio frames ahead of time;
  * caches STATIC greetings (inbound, fixed `welcome_message`, no {{variables}}) as WAV in the
    private S3 bucket under `voiceai-greeting-cache/`, with a shared Redis tier and a small
    in-process LRU in front (lookup order: LRU, Redis, S3);
  * for OUTBOUND calls, starts synthesis the moment the worker job begins (the phone is still
    ringing) so it is ready when the callee answers;
  * exposes `wait_for_callee_answer` so the greeting plays on answer, not into a ringing line.

FAILS OPEN everywhere: any error, timeout, missing S3 config or an unsupported TTS returns None and
the caller speaks the greeting the normal way, exactly as before. Nothing here may delay pickup:
the pickup path only ever checks whether the work is already finished.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import logging
import time
import wave
from collections import OrderedDict
from collections.abc import AsyncIterator

from livekit import rtc

from app.config import settings
from app.livekit import tts_normalizer
from app.providers.tts import models as tts_models
from app.services import s3_storage

logger = logging.getLogger("greeting_audio")

_FRAME_MS = 100
_LRU_MAX = 16
_lru: OrderedDict[str, bytes] = OrderedDict()


# ---------------------------------------------------------------------------------------------
# Cache key
# ---------------------------------------------------------------------------------------------
def _pinned_models_fingerprint() -> str:
    consts = sorted((k, v) for k, v in vars(tts_models).items() if k.isupper() and isinstance(v, str))
    return hashlib.sha256(repr(consts).encode()).hexdigest()[:12]


def greeting_cache_key(
    text: str,
    provider: str | None,
    voice: str | None,
    language: str | None,
    *,
    tuning: str = "",
) -> str:
    """sha256 of `text | provider | voice | pinned model set | language | tuning | normalizer`.
    Editing the greeting, changing the voice/provider/tuning, bumping a pinned TTS model (§3.39) or
    editing the pronunciation dictionary all produce a different key, so stale audio is never played."""
    parts = [
        text,
        provider or "",
        voice or "",
        _pinned_models_fingerprint(),
        language or "",
        tuning,
        tts_normalizer.dictionary_fingerprint() if settings.tts_normalize_enabled else "raw",
    ]
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


def pinned_models_fingerprint() -> str:
    """Public name for the pinned TTS model set fingerprint (shared with app/tts/voice_fingerprint.py)."""
    return _pinned_models_fingerprint()


def tuning_for_agent(agent_row) -> str:
    """Everything on the agent that changes how the same words sound: speaking rate, temperature, emotions, fallback language
    and (only when expressive mode is on) the steering note. Shared by the greeting key and the H12 voice fingerprint."""
    return "|".join(
        [
            str(getattr(agent_row, "tts_speaking_rate", "") or ""),
            str(getattr(agent_row, "tts_temperature", "") or ""),
            ",".join(getattr(agent_row, "tts_emotions", None) or []),
            str(getattr(agent_row, "tts_fallback_language", "") or ""),
            # OpenAI mini steering note changes how the same words sound
            str(getattr(agent_row, "tts_style_note", "") or "") if getattr(agent_row, "expressive_enabled", False) else "",
        ]
    )


def cache_key_for_agent(agent_row, text: str, language: str | None) -> str:
    tuning = tuning_for_agent(agent_row)
    return greeting_cache_key(
        text,
        getattr(agent_row, "tts_primary_voice", None),
        getattr(agent_row, "tts_primary_voice_id", None),
        language,
        tuning=tuning,
    )


def is_static_greeting(welcome_message: str | None) -> bool:
    """Only a fixed, typed-in welcome message with no {{variables}} may be cached. An LLM-written
    opening line (no welcome_message) changes every call and is never cached."""
    return bool(welcome_message and welcome_message.strip() and "{{" not in welcome_message)


# ---------------------------------------------------------------------------------------------
# WAV <-> frames
# ---------------------------------------------------------------------------------------------
def frame_to_wav(frame: rtc.AudioFrame) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(frame.num_channels)
        w.setsampwidth(2)  # int16
        w.setframerate(frame.sample_rate)
        w.writeframes(bytes(frame.data))
    return buf.getvalue()


def wav_to_frames(data: bytes) -> list[rtc.AudioFrame]:
    with wave.open(io.BytesIO(data), "rb") as w:
        channels, rate, pcm = w.getnchannels(), w.getframerate(), w.readframes(w.getnframes())
    per_chunk = max(1, rate * _FRAME_MS // 1000)
    step = per_chunk * channels * 2
    frames: list[rtc.AudioFrame] = []
    for i in range(0, len(pcm), step):
        chunk = pcm[i : i + step]
        frames.append(
            rtc.AudioFrame(
                data=chunk, sample_rate=rate, num_channels=channels, samples_per_channel=len(chunk) // (channels * 2)
            )
        )
    return frames


async def frames_iter(frames: list[rtc.AudioFrame]) -> AsyncIterator[rtc.AudioFrame]:
    for f in frames:
        yield f


# ---------------------------------------------------------------------------------------------
# Synthesis + cache
# ---------------------------------------------------------------------------------------------
async def synthesize_wav(tts, text: str, language: str | None) -> bytes | None:
    """Speak `text` with the agent's own TTS object into WAV bytes (None on any failure). The text
    is normalized exactly as live speech is, so the audio matches what a live call would say."""
    try:
        spoken = tts_normalizer.normalize_text(text, language) if settings.tts_normalize_enabled else text
        async with tts.synthesize(spoken) as stream:
            frame = await stream.collect()
        return frame_to_wav(frame)
    except Exception:
        logger.exception("LIVEKIT_GREETING_SYNTH_FAILED")
        return None


def _lru_get(key: str) -> bytes | None:
    data = _lru.get(key)
    if data is not None:
        _lru.move_to_end(key)
    return data


def _lru_put(key: str, data: bytes) -> None:
    _lru[key] = data
    _lru.move_to_end(key)
    while len(_lru) > _LRU_MAX:
        _lru.popitem(last=False)


# --- Shared Redis tier (between the in-process LRU and S3) -------------------------------------
# One worker process's LRU is invisible to the others, so after a restart or on a second worker the first call
# fell through to S3. Redis is the shared middle tier. It is strictly optional and fails open: a short timeout on
# every command, and a cool-down after a failure so a dead Redis costs one slow attempt, not one per call.
_redis_client = None
_redis_down_until = 0.0
_REDIS_COOLDOWN_S = 60.0


def _redis_key(key: str) -> str:
    return f"{settings.greeting_redis_prefix}:{key}"


def _get_redis():
    """The shared async Redis client, or None when the tier is off or cooling down after a failure."""
    global _redis_client
    if not settings.greeting_redis_cache_enabled or not settings.redis_url:
        return None
    if time.monotonic() < _redis_down_until:
        return None
    if _redis_client is None:
        import redis.asyncio as aioredis

        _redis_client = aioredis.from_url(
            settings.redis_url,
            socket_connect_timeout=settings.greeting_redis_timeout_s,
            socket_timeout=settings.greeting_redis_timeout_s,
        )
    return _redis_client


def _redis_failed(op: str) -> None:
    global _redis_client, _redis_down_until
    _redis_client = None  # rebuilt on the next attempt after the cool-down
    _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_S
    logger.warning("LIVEKIT_GREETING_REDIS_UNAVAILABLE op=%s — skipping the Redis tier for %.0fs", op, _REDIS_COOLDOWN_S)


async def _redis_get(key: str) -> bytes | None:
    client = _get_redis()
    if client is None:
        return None
    try:
        return await asyncio.wait_for(client.get(_redis_key(key)), timeout=settings.greeting_redis_timeout_s)
    except Exception:
        _redis_failed("get")
        return None


async def _redis_put(key: str, data: bytes) -> None:
    client = _get_redis()
    if client is None:
        return
    if len(data) > settings.greeting_redis_max_bytes:
        logger.info("LIVEKIT_GREETING_REDIS_SKIPPED_TOO_LARGE bytes=%d", len(data))
        return
    try:
        await asyncio.wait_for(
            client.set(_redis_key(key), data, ex=settings.greeting_redis_ttl_s),
            timeout=settings.greeting_redis_timeout_s,
        )
    except Exception:
        _redis_failed("set")


async def get_cached_wav(key: str) -> bytes | None:
    """In-process LRU, then Redis, then S3 (off the event loop). None on miss or any error. A hit in a
    lower tier is copied into the tiers above it."""
    data = _lru_get(key)
    if data is not None:
        return data
    data = await _redis_get(key)
    if data:
        logger.info("LIVEKIT_GREETING_REDIS_HIT")
        _lru_put(key, data)
        return data
    if not s3_storage.is_configured():
        return None
    data = await asyncio.to_thread(s3_storage.get_greeting_audio, s3_storage.greeting_cache_object_key(key))
    if data:
        _lru_put(key, data)
        await _redis_put(key, data)
    return data


async def store_cached_wav(key: str, data: bytes) -> None:
    _lru_put(key, data)
    await _redis_put(key, data)
    if s3_storage.is_configured():
        await asyncio.to_thread(s3_storage.put_greeting_audio, s3_storage.greeting_cache_object_key(key), data)


async def prepare_greeting(
    tts, text: str, *, agent_row, language: str | None, cacheable: bool, call_id
) -> list[rtc.AudioFrame] | None:
    """Frames ready to play for `text`, or None (caller speaks it normally). A static greeting is
    served from / written to the cache; anything else is synthesized for this call only."""
    try:
        key = cache_key_for_agent(agent_row, text, language) if cacheable and settings.greeting_cache_enabled else None
        if key:
            cached = await get_cached_wav(key)
            if cached:
                logger.info("[call=%s] LIVEKIT_GREETING_CACHE_HIT", call_id)
                return wav_to_frames(cached)
            logger.info("[call=%s] LIVEKIT_GREETING_CACHE_MISS", call_id)
        wav = await synthesize_wav(tts, text, language)
        if not wav:
            return None
        if key:
            await store_cached_wav(key, wav)
        return wav_to_frames(wav)
    except Exception:
        logger.exception("[call=%s] LIVEKIT_GREETING_PREPARE_FAILED", call_id)
        return None


# ---------------------------------------------------------------------------------------------
# Waiting for the callee to answer (outbound)
# ---------------------------------------------------------------------------------------------
_SIP_CALL_STATUS = "sip.callStatus"  # same attribute LiveKit's own AMD module waits on
_ACTIVE = "active"


def _sip_participants(room: rtc.Room) -> list:
    return [
        p for p in room.remote_participants.values() if p.kind == rtc.ParticipantKind.PARTICIPANT_KIND_SIP
    ]


async def wait_for_callee_answer(room: rtc.Room, timeout_s: float) -> bool:
    """True once the callee has answered OR there is nothing to wait for (no SIP participant, or no
    call-status attribute — i.e. exactly today's behaviour). False if the caller hung up or the
    wait timed out (the caller then speaks anyway: fail open)."""
    try:
        sip = _sip_participants(room)
        if not sip or all(_SIP_CALL_STATUS not in p.attributes for p in sip):
            return True
        if any(p.attributes.get(_SIP_CALL_STATUS) == _ACTIVE for p in sip):
            return True

        loop = asyncio.get_running_loop()
        done: asyncio.Future[bool] = loop.create_future()

        def _check(*_args) -> None:
            if done.done():
                return
            if any(p.attributes.get(_SIP_CALL_STATUS) == _ACTIVE for p in _sip_participants(room)):
                done.set_result(True)
            elif not _sip_participants(room):
                done.set_result(False)  # hung up before answering

        room.on("participant_attributes_changed", _check)
        room.on("participant_disconnected", _check)
        room.on("disconnected", lambda *_a: done.done() or done.set_result(False))
        try:
            return await asyncio.wait_for(done, timeout=timeout_s)
        finally:
            room.off("participant_attributes_changed", _check)
            room.off("participant_disconnected", _check)
    except Exception:
        logger.exception("LIVEKIT_GREETING_WAIT_ANSWER_FAILED — speaking now")
        return False
