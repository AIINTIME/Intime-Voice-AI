"""The shared tier: Redis (REDIS_URL), async, with a hard time limit and a circuit breaker.

Every call here is bounded by `voice_cache_lookup_timeout_ms`. An error or a timeout is a miss, never an exception for the caller.
After three failures in a row the tier is skipped for 60 seconds (same pattern as the guard and greeting stores), so a slow or
down Redis cannot slow the call.

What is stored: the chunk texts of one search, plus the tenant id and the collection ids they came from, as JSON, encrypted with the
tenant's own key. On every read the tenant and the collections are checked against the call before the texts are used; a mismatch
is a miss and a security log line. The shared tier is off when encryption is on but PII_ENCRYPTION_MASTER_KEY is missing: readable
chunks are never written to Redis.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time

from app.config import settings
from app.kbcache import crypto, keys

logger = logging.getLogger("kbcache")

_BREAKER_FAILS = 3
_BREAKER_COOLDOWN_S = 60.0
_REVISION_MIRROR_TTL_S = 60  # the Redis copy of a revision is a short lived hot copy of the database value
_VALUE_VERSION = 1


class SharedStore:
    def __init__(self) -> None:
        self._client = None
        self._fails = 0
        self._down_until = 0.0
        self._warned_key = False

    # ---- state -------------------------------------------------------------------------
    def _timeout_s(self) -> float:
        return max(0.01, settings.voice_cache_lookup_timeout_ms / 1000.0)

    def available(self) -> bool:
        """True when the shared tier may be used right now."""
        if not settings.redis_url:
            return False
        if settings.voice_cache_encrypt_values and not settings.pii_encryption_master_key:
            if not self._warned_key:
                self._warned_key = True
                logger.warning("KB_CACHE_SHARED_TIER_OFF reason=no_master_key (PII_ENCRYPTION_MASTER_KEY is not set); using per call memory only")
            return False
        return time.monotonic() >= self._down_until

    def _redis(self):
        if self._client is None:
            from redis import asyncio as aioredis

            t = self._timeout_s()
            self._client = aioredis.from_url(settings.redis_url, socket_connect_timeout=t, socket_timeout=t)
        return self._client

    def _failed(self, exc: BaseException, what: str) -> None:
        self._fails += 1
        self._client = None  # rebuilt on the next try
        if self._fails >= _BREAKER_FAILS:
            self._down_until = time.monotonic() + _BREAKER_COOLDOWN_S
            self._fails = 0
            logger.warning("KB_CACHE_REDIS_DOWN op=%s error=%s cooldown_s=%d", what, type(exc).__name__, _BREAKER_COOLDOWN_S)

    def _ok(self) -> None:
        self._fails = 0

    # ---- values --------------------------------------------------------------------------
    @staticmethod
    def _pack(tenant_id, collection_ids, texts) -> bytes:
        body = json.dumps(
            {"v": _VALUE_VERSION, "t": str(tenant_id), "c": sorted(str(c) for c in collection_ids), "x": list(texts)},
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8")
        return crypto.encrypt(tenant_id, body) if settings.voice_cache_encrypt_values else body

    @staticmethod
    def _unpack(tenant_id, collection_ids, blob: bytes):
        """The texts, or None when the value is damaged, from another tenant or for other collections."""
        try:
            body = crypto.decrypt(tenant_id, blob) if settings.voice_cache_encrypt_values else blob
            data = json.loads(body.decode("utf-8"))
        except Exception:
            return None, False
        if (
            not isinstance(data, dict)
            or data.get("v") != _VALUE_VERSION
            or data.get("t") != str(tenant_id)
            or data.get("c") != sorted(str(c) for c in collection_ids)
            or not isinstance(data.get("x"), list)
        ):
            return None, True  # readable but not for this call: the tenant or collections do not match
        return tuple(str(x) for x in data["x"]), False

    # ---- operations ----------------------------------------------------------------------
    async def get(self, tenant_id, key: str, collection_ids, stats=None):
        if not self.available():
            return None
        try:
            blob = await asyncio.wait_for(self._redis().get(key), timeout=self._timeout_s())
        except (asyncio.TimeoutError, Exception) as exc:  # noqa: BLE001 - any failure is a miss
            self._failed(exc, "get")
            if stats is not None:
                stats.redis_errors += 1
            return None
        self._ok()
        if blob is None:
            return None
        texts, mismatch = self._unpack(tenant_id, collection_ids, blob)
        if mismatch:
            logger.error("KB_CACHE_TENANT_MISMATCH tenant=%s key_prefix=%s", tenant_id, key[:12])
            if stats is not None:
                stats.mismatches += 1
        return texts

    async def put(self, tenant_id, key: str, collection_ids, texts, stats=None) -> bool:
        if not self.available() or not texts:
            return False
        try:
            blob = self._pack(tenant_id, collection_ids, texts)
            ttl = max(1, settings.voice_cache_default_ttl_seconds)
            index = keys.tenant_index_key(tenant_id)
            pipe = self._redis().pipeline(transaction=False)
            pipe.set(key, blob, ex=ttl)
            pipe.sadd(index, key)
            pipe.expire(index, ttl + 60)
            await asyncio.wait_for(pipe.execute(), timeout=self._timeout_s())
        except (asyncio.TimeoutError, Exception) as exc:  # noqa: BLE001
            if isinstance(exc, crypto.CacheCryptoError):
                logger.warning("KB_CACHE_ENCRYPT_FAILED error=%s", type(exc).__name__)
                return False
            self._failed(exc, "put")
            if stats is not None:
                stats.redis_errors += 1
            return False
        self._ok()
        return True

    async def get_revisions(self, collection_ids, stats=None) -> dict[str, int]:
        """The Redis copy of the revisions it has, by collection id. Missing ones are simply absent."""
        if not self.available() or not collection_ids:
            return {}
        ids = [str(c) for c in collection_ids]
        try:
            values = await asyncio.wait_for(self._redis().mget([keys.revision_key(i) for i in ids]), timeout=self._timeout_s())
        except (asyncio.TimeoutError, Exception) as exc:  # noqa: BLE001
            self._failed(exc, "mget")
            if stats is not None:
                stats.redis_errors += 1
            return {}
        self._ok()
        found: dict[str, int] = {}
        for collection_id, raw in zip(ids, values):
            if raw is None:
                continue
            try:
                found[collection_id] = int(raw)
            except (TypeError, ValueError):
                continue
        return found

    async def seed_revisions(self, revisions: dict[str, int], stats=None) -> None:
        """Copies database revisions into Redis only where Redis has none (SET NX), so it can never move a revision backwards."""
        if not self.available() or not revisions:
            return
        try:
            pipe = self._redis().pipeline(transaction=False)
            for collection_id, value in revisions.items():
                pipe.set(keys.revision_key(collection_id), int(value), ex=_REVISION_MIRROR_TTL_S, nx=True)
            await asyncio.wait_for(pipe.execute(), timeout=self._timeout_s())
        except (asyncio.TimeoutError, Exception) as exc:  # noqa: BLE001
            self._failed(exc, "seed")
            if stats is not None:
                stats.redis_errors += 1
            return
        self._ok()


_store: SharedStore | None = None


def get_store() -> SharedStore:
    global _store
    if _store is None:
        _store = SharedStore()
    return _store


def reset_for_tests() -> None:
    global _store
    _store = None
