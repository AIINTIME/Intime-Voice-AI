"""The Knowledge Base search with the cache in front of it.

Order for one question:
  1. clean up the question and build the key (tenant, collections and their revisions, storage mode, question);
  2. this call's own memory;
  3. the shared Redis tier, unless the company uses its own storage (its knowledge is never copied into our Redis);
  4. a real search through `fetch` (the existing Pinecone path), one search per key at a time.
Only a search that found something is saved. Empty, failed or timed out searches are never stored.

Anything that cannot be proven safe (no tenant, an unreadable storage choice, an unknown revision) skips the cache and searches
fresh. With the cache switched off the caller never comes here.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict

from app.config import settings
from app.kbcache import keys, metrics, revision
from app.kbcache.store import get_store

logger = logging.getLogger("kbcache")

_inflight: dict[str, asyncio.Future] = {}
_background: set[asyncio.Task] = set()
_BACKGROUND_MAX = 32


def active() -> bool:
    """Both switches on."""
    return bool(settings.voice_cache_enabled and settings.voice_exact_cache_enabled)


class CallCache:
    """This call's own memory: a few recent results, dropped with the call."""

    def __init__(self) -> None:
        self._items: OrderedDict[str, tuple[float, tuple[str, ...]]] = OrderedDict()

    def get(self, key: str):
        item = self._items.get(key)
        if item is None:
            return None
        if item[0] <= time.monotonic():
            self._items.pop(key, None)
            return None
        self._items.move_to_end(key)
        return item[1]

    def put(self, key: str, texts: tuple[str, ...]) -> None:
        if not texts:
            return
        self._items[key] = (time.monotonic() + max(1, settings.voice_cache_default_ttl_seconds), texts)
        self._items.move_to_end(key)
        while len(self._items) > max(1, settings.voice_cache_max_entries):
            self._items.popitem(last=False)


def _texts(results: list[dict], top_k: int) -> tuple[str, ...]:
    return tuple(r["text"] for r in results[:top_k] if r.get("text"))


def _scores(results: list[dict]) -> tuple[float | None, float | None]:
    def _s(i: int):
        try:
            return float(results[i].get("score")) if len(results) > i and results[i].get("score") is not None else None
        except (TypeError, ValueError):
            return None

    return _s(0), _s(1)


async def _storage_mode(tenant_id) -> str | None:
    """"managed", "custom" or "none" (not chosen yet, the platform storage), or None when it cannot be read."""
    from app.services import tenant_storage

    try:
        choice = await asyncio.to_thread(tenant_storage.get_choice, tenant_id)
    except Exception:
        return None
    return choice or "none"


def _spawn_background(coro) -> None:
    if len(_background) >= _BACKGROUND_MAX:
        coro.close()
        return
    task = asyncio.ensure_future(coro)
    _background.add(task)
    task.add_done_callback(_background.discard)
    task.add_done_callback(lambda t: t.cancelled() or t.exception())


async def search_texts(
    *,
    query: str,
    top_k: int,
    collection_ids,
    tenant_id,
    agent_id,
    fetch,
    state: CallCache,
    stats: metrics.KbCacheStats,
    call_id=None,
) -> tuple[str, ...]:
    """The chunk texts for `query`. `fetch(query, top_k, collection_ids, tenant_id)` is the real search (blocking, run in a
    thread) and returns the merged result dicts, best first."""
    t0 = time.perf_counter()
    qhash = keys.query_hash(query)
    store = get_store()

    async def _plain(source: str) -> tuple[str, ...]:
        results = await asyncio.to_thread(fetch, query, top_k, collection_ids, tenant_id)
        texts = _texts(results, top_k)
        top, second = _scores(results)
        stats.record(call_id=call_id, qhash=qhash, source=source, ms=(time.perf_counter() - t0) * 1000, chunks=len(texts), result="ok" if texts else "empty", top=top, second=second)
        return texts

    query_norm = keys.normalise_query(query)
    if tenant_id is None or not collection_ids or not query_norm:
        return await _plain("bypass")
    mode = await _storage_mode(tenant_id)
    if mode is None:
        return await _plain("bypass")
    revisions = await revision.current(tenant_id, collection_ids, store, stats)
    if revisions is None:
        return await _plain("bypass")

    digest = keys.digest(
        tenant_id=tenant_id, collection_ids=collection_ids, revisions=revisions, top_k=top_k, query_norm=query_norm, mode=mode, agent_id=agent_id
    )
    key = keys.redis_key(tenant_id, digest)
    shared_ok = mode != "custom" and store.available()

    hit = state.get(key)
    if hit is not None:
        stats.record(call_id=call_id, qhash=qhash, source="call", ms=(time.perf_counter() - t0) * 1000, chunks=len(hit), result="ok")
        return hit
    if shared_ok:
        hit = await store.get(tenant_id, key, collection_ids, stats)
        if hit is not None:
            state.put(key, hit)
            stats.record(call_id=call_id, qhash=qhash, source="redis", ms=(time.perf_counter() - t0) * 1000, chunks=len(hit), result="ok")
            return hit

    async def _fetch_and_store():
        t_fetch = time.perf_counter()
        results = await asyncio.to_thread(fetch, query, top_k, collection_ids, tenant_id)
        # Logged here, inside the shared search, so a search whose caller gave up or was cancelled (a discarded early search, a
        # turn that timed out) still reports how long it really took. Numbers only.
        logger.info("LIVEKIT_KB_FETCH_DONE q=%s ms=%d chunks=%d", qhash, (time.perf_counter() - t_fetch) * 1000, len(results))
        texts = _texts(results, top_k)
        top, second = _scores(results)
        if texts:
            state.put(key, texts)
            if shared_ok:
                _spawn_background(store.put(tenant_id, key, collection_ids, texts, stats))
        else:
            stats.not_cached_empty += 1
        return texts, top, second

    joined = False
    future = _inflight.get(key)
    if future is None:
        future = asyncio.ensure_future(_fetch_and_store())
        _inflight[key] = future

        def _done(f: asyncio.Future, _key=key) -> None:
            _inflight.pop(_key, None)
            if not f.cancelled():
                f.exception()  # retrieved, so asyncio never logs "exception was never retrieved"

        future.add_done_callback(_done)
    else:
        joined = True
    try:
        texts, top, second = await asyncio.shield(future)
    except asyncio.CancelledError:
        raise
    except Exception:
        stats.not_cached_error += 1
        stats.record(call_id=call_id, qhash=qhash, source="joined" if joined else "pinecone", ms=(time.perf_counter() - t0) * 1000, chunks=0, result="error")
        raise
    stats.record(
        call_id=call_id,
        qhash=qhash,
        source="joined" if joined else "pinecone",
        ms=(time.perf_counter() - t0) * 1000,
        chunks=len(texts),
        result="ok" if texts else "empty",
        top=top,
        second=second,
    )
    return texts
