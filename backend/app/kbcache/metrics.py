"""Counters and log lines for the Knowledge Base search cache.

One `LIVEKIT_KB_SEARCH` line per search and one `LIVEKIT_KB_CACHE_SUMMARY` line per call. Numbers and short hashes only: never the
caller's words, never a chunk of text. Works with the cache switched off too (source "legacy"), so there is a baseline to compare with.
"""

from __future__ import annotations

import logging
from collections import Counter

from app.config import settings

logger = logging.getLogger("kbcache")

SOURCES = ("call", "redis", "pinecone", "joined", "legacy", "bypass")


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, int(round((pct / 100.0) * (len(ordered) - 1))))
    return ordered[index]


class KbCacheStats:
    """Per call. Not shared between calls."""

    def __init__(self) -> None:
        self.sources: Counter[str] = Counter()
        self.results: Counter[str] = Counter()
        self.redis_errors = 0
        self.not_cached_empty = 0
        self.not_cached_error = 0
        self.mismatches = 0
        self._ms: list[float] = []
        self._ms_pinecone: list[float] = []
        self.on_search = None  # optional callback(ms, source): the latency debugger (app/livekit/turn_latency.py) listens here

    def record(
        self,
        *,
        call_id=None,
        qhash: str,
        source: str,
        ms: float,
        chunks: int,
        result: str,
        top: float | None = None,
        second: float | None = None,
    ) -> None:
        self.sources[source] += 1
        self.results[result] += 1
        self._ms.append(ms)
        if source in ("pinecone", "legacy", "bypass", "joined"):
            self._ms_pinecone.append(ms)
        if self.on_search is not None:
            try:
                self.on_search(ms, source)
            except Exception:  # noqa: BLE001  (a debugging aid never touches a search)
                logger.exception("KB_SEARCH_LISTENER_FAILED")
        if not settings.voice_cache_metrics_enabled:
            return
        logger.info(
            "[call=%s] LIVEKIT_KB_SEARCH q=%s source=%s ms=%d chunks=%d result=%s top=%s second=%s",
            call_id,
            qhash,
            source,
            round(ms),
            chunks,
            result,
            "-" if top is None else f"{top:.3f}",
            "-" if second is None else f"{second:.3f}",
        )

    def summary_line(self, call_id) -> str | None:
        total = sum(self.sources.values())
        if total == 0:
            return None
        hits = self.sources["call"] + self.sources["redis"]
        return (
            f"[call={call_id}] LIVEKIT_KB_CACHE_SUMMARY searches={total} hits={hits} "
            f"call={self.sources['call']} redis={self.sources['redis']} pinecone={self.sources['pinecone']} "
            f"joined={self.sources['joined']} legacy={self.sources['legacy']} bypass={self.sources['bypass']} "
            f"empty_not_cached={self.not_cached_empty} error_not_cached={self.not_cached_error} "
            f"redis_errors={self.redis_errors} tenant_mismatch={self.mismatches} "
            f"p50_ms={_percentile(self._ms, 50):.0f} p95_ms={_percentile(self._ms, 95):.0f} "
            f"search_p50_ms={_percentile(self._ms_pinecone, 50):.0f}"
        )
