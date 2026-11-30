"""In-memory stand-ins for the audio cache ports (H12). Test helper only, not a test file."""

from __future__ import annotations

import asyncio


class FakeStorage:
    """StorageAdapter: put / get / delete / delete_prefix over a dict. Counts reads so tests can see hot-memory hits."""

    def __init__(self, delay_s: float = 0.0):
        self.files: dict[str, bytes] = {}
        self.gets = 0
        self.delay_s = delay_s

    async def put(self, path: str, data: bytes) -> None:
        self.files[path] = data

    async def get(self, path: str) -> bytes | None:
        self.gets += 1
        if self.delay_s:
            await asyncio.sleep(self.delay_s)
        return self.files.get(path)

    async def delete(self, path: str) -> None:
        self.files.pop(path, None)

    async def delete_prefix(self, prefix: str) -> int:
        gone = [p for p in self.files if p.startswith(prefix)]
        for p in gone:
            del self.files[p]
        return len(gone)


class FakeKeyMap:
    """KeyMap: cache key to storage location, plus a per-tenant index so purge needs no SCAN."""

    def __init__(self):
        self.map: dict[str, str] = {}
        self.ttls: dict[str, int] = {}
        self.by_tenant: dict[str, set[str]] = {}

    async def get(self, key: str) -> str | None:
        return self.map.get(key)

    async def set(self, key: str, location: str, ttl_s: int, tenant_id: str) -> None:
        self.map[key] = location
        self.ttls[key] = ttl_s
        self.by_tenant.setdefault(tenant_id, set()).add(key)

    async def delete(self, key: str, tenant_id: str) -> None:
        self.map.pop(key, None)
        self.by_tenant.get(tenant_id, set()).discard(key)

    async def purge_tenant(self, tenant_id: str) -> list[str]:
        keys = sorted(self.by_tenant.pop(tenant_id, set()))
        for k in keys:
            self.map.pop(k, None)
        return keys

    locked = frozenset()  # not `set()`: this class defines a method named set

    async def try_lock(self, key: str, ttl_s: int) -> bool:
        """True when this worker may render. Another worker holds the lock while `locked` is non-empty."""
        return not self.locked


class FakeRedisClient:
    """Just enough of redis.asyncio for RedisKeyMap."""

    def __init__(self):
        self.kv: dict[str, str] = {}
        self.ex: dict[str, int] = {}
        self.sets: dict[str, set[str]] = {}

    async def get(self, k):
        return self.kv.get(k)

    async def set(self, k, v, ex=None, nx=False):
        if nx and k in self.kv:
            return None
        self.kv[k] = v
        if ex is not None:
            self.ex[k] = ex
        return True

    async def delete(self, *ks):
        for k in ks:
            self.kv.pop(k, None)
            self.sets.pop(k, None)

    async def sadd(self, k, *vs):
        self.sets.setdefault(k, set()).update(vs)

    async def srem(self, k, *vs):
        self.sets.get(k, set()).difference_update(vs)

    async def smembers(self, k):
        return set(self.sets.get(k, set()))


def fake_wav(tag: str = "clip") -> bytes:
    """Recognisable fake audio. Not a real WAV: the cache treats audio as opaque bytes."""
    return b"RIFF" + tag.encode() + b"-AUDIO-PAYLOAD" * 8
