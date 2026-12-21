"""Shared Knowledge Base search cache (voice calls).

  retrieval.search_texts   the search with the cache in front (live calls)
  admin.bump / bump_tenant raise a collection's kb_revision when its content changes (app routes)
  admin.purge_tenant       delete a company's entries from Redis (storage switch)
  metrics.KbCacheStats     per call counters and the LIVEKIT_KB_SEARCH log lines

Switched on by VOICE_CACHE_ENABLED and VOICE_EXACT_CACHE_ENABLED, both default false. Off: the live call is exactly as before.
"""

from app.kbcache import admin, keys, metrics, revision
from app.kbcache.retrieval import CallCache, active, search_texts

__all__ = ["admin", "keys", "metrics", "revision", "CallCache", "active", "search_texts"]
