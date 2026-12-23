"""The writing side, used by the app's own routes (synchronous).

`bump` raises a collection's revision. It is called in the same transaction as every change to a collection's content, so an old
cache entry stops matching the moment the change is committed. It never raises: a failure is logged and the route carries on (the
5 second window and the 10 minute expiry still bound how long an old entry could live).

`purge_tenant` deletes a company's cache entries from Redis (a storage switch). It is a clean up on top of the key: even if it fails,
the revision and the storage mode in the key keep old entries from being read.
"""

from __future__ import annotations

import logging
import time
import uuid

from sqlalchemy import case, select, update

from app.config import settings
from app.kbcache import keys
from app.models.knowledge import KnowledgeBase

logger = logging.getLogger("kbcache")

_MIRROR_TTL_S = 60
_sync_client = None


def _redis():
    """A small synchronous Redis client, only when the cache is switched on. None otherwise."""
    global _sync_client
    if not (settings.voice_cache_enabled and settings.redis_url):
        return None
    if _sync_client is None:
        import redis

        _sync_client = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=0.25, socket_timeout=0.25)
    return _sync_client


def _mirror(collection_id, value: int) -> None:
    client = _redis()
    if client is None:
        return
    try:
        client.set(keys.revision_key(collection_id), int(value), ex=_MIRROR_TTL_S)
    except Exception:
        logger.warning("KB_CACHE_MIRROR_FAILED collection=%s", collection_id)


def bump(db, collection_id) -> int | None:
    """Raises the revision of one collection. Runs inside the caller's transaction (caller commits). Returns the new value."""
    try:
        now_ms = int(time.time() * 1000)
        following = KnowledgeBase.kb_revision + 1
        with db.begin_nested():  # a savepoint: a failure (for example the column is missing) must not break the caller's transaction
            db.execute(
                update(KnowledgeBase)
                .where(KnowledgeBase.id == collection_id)
                .values(kb_revision=case((following > now_ms, following), else_=now_ms))
                .execution_options(synchronize_session=False)
            )
        value = db.scalar(select(KnowledgeBase.kb_revision).where(KnowledgeBase.id == collection_id))
    except Exception:
        logger.exception("KB_CACHE_BUMP_FAILED collection=%s", collection_id)
        return None
    if value is not None:
        _mirror(collection_id, value)
        logger.info("KB_CACHE_REVISION_BUMPED collection=%s", collection_id)
    return value


def bump_tenant(db, tenant_id) -> int:
    """Raises every collection of a company (the company changed where its knowledge lives). Returns how many were raised."""
    try:
        ids = list(db.scalars(select(KnowledgeBase.id).where(KnowledgeBase.tenant_id == tenant_id)).all())
    except Exception:
        logger.exception("KB_CACHE_BUMP_TENANT_FAILED tenant=%s", tenant_id)
        return 0
    return sum(1 for collection_id in ids if bump(db, collection_id) is not None)


def purge_tenant(tenant_id: uuid.UUID) -> int:
    """Deletes this company's cache entries from Redis. Best effort, returns how many keys were deleted."""
    client = _redis()
    if client is None:
        return 0
    index = keys.tenant_index_key(tenant_id)
    deleted = 0
    try:
        members = list(client.smembers(index))
        for start in range(0, len(members), 200):
            deleted += int(client.delete(*members[start : start + 200]) or 0)
        client.delete(index)
    except Exception:
        logger.warning("KB_CACHE_PURGE_FAILED tenant=%s", tenant_id)
        return deleted
    logger.info("KB_CACHE_PURGED tenant=%s keys=%d", tenant_id, deleted)
    return deleted
