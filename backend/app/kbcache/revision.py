"""Reads each collection's `kb_revision` for the cache key.

Three levels, cheapest first: this process (trusted for `voice_cache_revision_ttl_seconds`, 5 s by default), the short lived copy in
Redis (written by the app whenever it raises a revision), then the database, which is the truth. If a revision cannot be found for
every collection (a row that is gone, a database error, the migration not applied) the answer is None and the caller skips the cache
and searches fresh. A cache that cannot prove its entry is current does not answer.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid

from sqlalchemy import select

from app.config import settings
from app.database import SessionLocal
from app.models.knowledge import KnowledgeBase

logger = logging.getLogger("kbcache")

_local: dict[str, tuple[int, float]] = {}
_LOCAL_MAX = 4096


def clear_local() -> None:
    _local.clear()


def _read_db(tenant_id, collection_ids: list[str]) -> dict[str, int]:
    """Database revisions for the tenant's own live collections. Filtered by tenant explicitly: this session is not bound to one."""
    db = SessionLocal()
    try:
        rows = db.execute(
            select(KnowledgeBase.id, KnowledgeBase.kb_revision).where(
                KnowledgeBase.id.in_([uuid.UUID(i) for i in collection_ids]),
                KnowledgeBase.tenant_id == tenant_id,
                KnowledgeBase.deleted_at.is_(None),
                KnowledgeBase.purged_at.is_(None),
            )
        ).all()
        return {str(row[0]): int(row[1]) for row in rows}
    except Exception:
        logger.exception("KB_CACHE_REVISION_DB_FAILED tenant=%s", tenant_id)
        return {}
    finally:
        db.close()


async def current(tenant_id, collection_ids, store, stats=None) -> dict[str, int] | None:
    ids = [str(c) for c in collection_ids]
    now = time.monotonic()
    ttl = max(0, settings.voice_cache_revision_ttl_seconds)

    def _name(i: str) -> str:
        return f"{tenant_id}:{i}"

    stale = [i for i in ids if _name(i) not in _local or now - _local[_name(i)][1] > ttl]
    if stale:
        got = await store.get_revisions(stale, stats)
        missing = [i for i in stale if i not in got]
        if missing:
            from_db = await asyncio.to_thread(_read_db, tenant_id, missing)
            got.update(from_db)
            if from_db:
                await store.seed_revisions(from_db, stats)
        for i in stale:
            if i not in got:
                return None
            if len(_local) > _LOCAL_MAX:
                _local.clear()
            _local[_name(i)] = (got[i], now)
    return {i: _local[_name(i)][0] for i in ids}
