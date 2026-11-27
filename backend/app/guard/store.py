"""Where idempotency keys live: Redis when it is reachable, memory always.

Three states per key: reserved (a write is in flight, short expiry), done (it succeeded, kept for a day) and absent
(never tried, failed, or expired). A call runs inside one worker process, so the in-process copy already blocks
duplicates within a call. Redis adds protection across workers and restarts. If Redis is down the guard keeps working
on memory alone and logs it, once per cool-down.

The key already carries tenant and session (see app.guard.tools.idempotency_key), so two tenants never meet.
"""

from __future__ import annotations

import logging
import time

from app.config import settings

logger = logging.getLogger("livekit_guard")

_RESERVED = "reserved"
_DONE = "done"


class MemoryStore:
    def __init__(self, clock=None) -> None:
        self._clock = clock or time.monotonic
        self._data: dict[str, tuple[str, float]] = {}

    def _live(self, key: str) -> str | None:
        entry = self._data.get(key)
        if entry is None:
            return None
        state, expires = entry
        if self._clock() >= expires:
            del self._data[key]
            return None
        return state

    async def reserve(self, key: str, ttl_s: int) -> bool:
        if self._live(key) is not None:
            return False
        self._data[key] = (_RESERVED, self._clock() + ttl_s)
        return True

    async def mark_done(self, key: str, ttl_s: int) -> None:
        self._data[key] = (_DONE, self._clock() + ttl_s)

    async def release(self, key: str) -> None:
        self._data.pop(key, None)

    async def is_done(self, key: str) -> bool:
        return self._live(key) == _DONE


class RedisStore:
    """Memory first, then Redis. Every Redis call is bounded by a short timeout and fails over to memory only."""

    COOLDOWN_S = 60.0

    def __init__(self, url: str, timeout_s: float, memory: MemoryStore | None = None) -> None:
        self._url, self._timeout_s = url, timeout_s
        self._memory = memory or MemoryStore()
        self._client = None
        self._failed_until = 0.0

    def _redis(self):
        if time.monotonic() < self._failed_until:
            return None
        if self._client is None:
            import redis.asyncio as aioredis

            self._client = aioredis.from_url(
                self._url, socket_connect_timeout=self._timeout_s, socket_timeout=self._timeout_s, decode_responses=True
            )
        return self._client

    def _failed(self, what: str) -> None:
        self._client = None
        self._failed_until = time.monotonic() + self.COOLDOWN_S
        logger.warning("LIVEKIT_GUARD_REDIS_DOWN op=%s — using in-process idempotency only for %.0fs", what, self.COOLDOWN_S)

    async def reserve(self, key: str, ttl_s: int) -> bool:
        if not await self._memory.reserve(key, ttl_s):
            return False
        client = self._redis()
        if client is None:
            return True
        try:
            if await client.set(key, _RESERVED, nx=True, ex=ttl_s):
                return True
        except Exception:
            self._failed("reserve")
            return True
        await self._memory.release(key)  # another worker holds it
        return False

    async def mark_done(self, key: str, ttl_s: int) -> None:
        await self._memory.mark_done(key, ttl_s)
        client = self._redis()
        if client is None:
            return
        try:
            await client.set(key, _DONE, ex=ttl_s)
        except Exception:
            self._failed("mark_done")

    async def release(self, key: str) -> None:
        await self._memory.release(key)
        client = self._redis()
        if client is None:
            return
        try:
            await client.delete(key)
        except Exception:
            self._failed("release")

    async def is_done(self, key: str) -> bool:
        if await self._memory.is_done(key):
            return True
        client = self._redis()
        if client is None:
            return False
        try:
            return (await client.get(key)) == _DONE
        except Exception:
            self._failed("is_done")
            return False


_store = None


def get_store():
    """One store per process. Redis only when switched on and a URL is set."""
    global _store
    if _store is None:
        if settings.guard_redis_enabled and settings.redis_url:
            _store = RedisStore(settings.redis_url, settings.guard_redis_timeout_s)
        else:
            _store = MemoryStore()
    return _store
