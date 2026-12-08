"""Builds the process-wide AudioCache from settings (H12). Returns None when the cache is off or cannot run, so every caller
falls back to today's behaviour (speak live, play no cached clip).

Not wired into app/livekit/agent_session.py yet: H17 is the first consumer and will call get_audio_cache().get_clip(...).
[TO CONFIRM] zero-retention: no tenant flag exists in the repo, so every tenant is treated as zero-retention for now. Only
fixed lines are cached, in the fixed-line prefix of the platform bucket. Replace _is_zero_retention when the flag exists.
"""

from __future__ import annotations

import logging
from typing import Optional

from app.config import settings
from app.services import s3_storage
from app.tts.adapters import RedisKeyMap, S3PlatformStorage
from app.tts.audio_cache import _CONFIG, AudioCache, Synthesizer
from app.tts.clip_crypto import ClipCrypto

logger = logging.getLogger("audio_cache")

_cache: Optional[AudioCache] = None


def _is_zero_retention(_tenant_id: str) -> bool:
    return True  # [TO CONFIRM] safe default until a tenant retention flag exists


def build_audio_cache(synth: Optional[Synthesizer] = None) -> Optional[AudioCache]:
    if not settings.audio_cache_enabled:
        return None
    if not settings.redis_url or not s3_storage.is_configured() or not settings.pii_encryption_master_key:
        logger.warning("AUDIO_CACHE_DISABLED_MISSING_CONFIG redis=%s s3=%s key=%s",
                       bool(settings.redis_url), s3_storage.is_configured(), bool(settings.pii_encryption_master_key))
        return None
    import redis.asyncio as aioredis

    client = aioredis.from_url(
        settings.redis_url, socket_connect_timeout=_CONFIG.lookup_timeout_s, socket_timeout=_CONFIG.lookup_timeout_s
    )
    return AudioCache(
        storage=S3PlatformStorage(_CONFIG.tenant_prefix),
        fixed_storage=S3PlatformStorage(_CONFIG.fixed_prefix),
        keymap=RedisKeyMap(client),
        crypto=ClipCrypto(),
        synth=synth,
        is_zero_retention=_is_zero_retention,
    )


def get_audio_cache() -> Optional[AudioCache]:
    """The shared instance, built on first use. None when off. The synthesizer is attached by the caller that owns a TTS object."""
    global _cache
    if _cache is None:
        _cache = build_audio_cache()
    return _cache


def reset_for_tests() -> None:
    global _cache
    _cache = None
