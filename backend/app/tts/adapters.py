"""Concrete ports for the audio cache (H12): Redis key map and platform-bucket storage.

[TO CONFIRM with Subhodip] S3PlatformStorage stands in for the tenant StorageAdapter. It writes to the platform bucket only.
A tenant's own bucket (app/services/tenant_storage.py) is not used yet: that feature covers Knowledge Base files only and is
off by default (TENANT_STORAGE_ENABLED=false).
"""

from __future__ import annotations

import asyncio

from app.services import s3_storage


class RedisKeyMap:
    """Cache key to storage location. Redis holds only this map, never audio. A per-tenant index set lets purge run without SCAN."""

    def __init__(self, client, *, index_prefix: str = "tts-index"):
        self._r = client
        self._index_prefix = index_prefix

    def _index(self, tenant_id: str) -> str:
        return f"{self._index_prefix}:{tenant_id}"

    async def get(self, key: str) -> str | None:
        value = await self._r.get(key)
        if value is None:
            return None
        return value.decode() if isinstance(value, bytes) else value

    async def set(self, key: str, location: str, ttl_s: int, tenant_id: str) -> None:
        await self._r.set(key, location, ex=ttl_s)
        await self._r.sadd(self._index(tenant_id), key)

    async def delete(self, key: str, tenant_id: str) -> None:
        await self._r.delete(key)
        await self._r.srem(self._index(tenant_id), key)

    async def purge_tenant(self, tenant_id: str) -> list[str]:
        members = await self._r.smembers(self._index(tenant_id))
        keys = sorted(m.decode() if isinstance(m, bytes) else m for m in members)
        if keys:
            await self._r.delete(*keys)
        await self._r.delete(self._index(tenant_id))
        return keys

    async def try_lock(self, key: str, ttl_s: int) -> bool:
        """SET NX with expiry. True when this worker won the right to render the clip."""
        return bool(await self._r.set(f"{key}:lock", "1", ex=ttl_s, nx=True))


class S3PlatformStorage:
    """StorageAdapter over the platform bucket under one prefix. Blocking boto3 calls run off the event loop."""

    def __init__(self, prefix: str):
        self._prefix = prefix.strip("/")

    def _key(self, path: str) -> str:
        return f"{self._prefix}/{path}"

    async def put(self, path: str, data: bytes) -> None:
        await asyncio.to_thread(s3_storage.put_object_bytes, self._key(path), data)

    async def get(self, path: str) -> bytes | None:
        return await asyncio.to_thread(s3_storage.get_object_bytes, self._key(path))

    async def delete(self, path: str) -> None:
        await asyncio.to_thread(s3_storage.delete_object_key, self._key(path))

    async def delete_prefix(self, prefix: str) -> int:
        return await asyncio.to_thread(s3_storage.delete_prefix, self._key(prefix))
