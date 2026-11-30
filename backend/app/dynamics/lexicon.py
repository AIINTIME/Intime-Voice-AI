"""Pronunciation lexicon (H17 S6): per-tenant, versioned, applied to TTS text and loaded as STT keywords.

Matching uses Unicode-aware lookarounds. Python's \\b treats a Hindi or Bengali vowel sign (a combining mark) as a non-word character,
so it fails on a term that ends in one. Here the word character set is \\w plus Devanagari (U+0900 to U+097F) and Bengali
(U+0980 to U+09FF), minus the danda and the symbol signs listed at _WORD. A term never matches inside a longer word. All terms are matched in ONE pass, longest first, so a replacement is
never scanned again. Latin terms match regardless of case.

Changes apply without a deploy: LexiconStore re-reads a tenant's lexicon after a short TTL, and keeps the last good one if a refresh
fails. A multi-word term that is split across two streamed chunks of LLM text may be missed: the stream buffers up to the last
whitespace only. Single-word terms are always whole.
"""

from __future__ import annotations

import logging
import re
import time
import unicodedata
from typing import AsyncIterable, AsyncIterator, Callable, Optional

logger = logging.getLogger("livekit_dynamics")

# Devanagari and Bengali letters, vowel signs and digits count as word characters. Left OUT: the danda and double danda (U+0964,
# U+0965, the Hindi full stop), the abbreviation sign (U+0970) and the Bengali currency and numerator signs (U+09F2 to U+09FB),
# which are punctuation or symbols. With the danda inside the class, a term at the end of a sentence ("...बीएचके।") never matched.
_WORD = r"[\wऀ-ॣ०-९ॱ-ॿঀ-ৱৼ-৿]"


class Lexicon:
    def __init__(self, entries: dict, version: str = ""):
        self.version = version or ""
        self._terms: list = []
        self._map: dict = {}
        for term, spoken in (entries or {}).items():
            if not isinstance(term, str) or not isinstance(spoken, str) or not term.strip():
                continue
            clean = unicodedata.normalize("NFC", term.strip())
            self._terms.append(clean)
            self._map[clean.casefold()] = spoken
        ordered = sorted(set(self._terms), key=len, reverse=True)
        self._pattern = (
            re.compile(rf"(?<!{_WORD})(?:{'|'.join(re.escape(t) for t in ordered)})(?!{_WORD})", re.IGNORECASE)
            if ordered
            else None
        )

    def apply(self, text: str) -> str:
        if not isinstance(text, str) or not text or self._pattern is None:
            return text
        norm = unicodedata.normalize("NFC", text)
        return self._pattern.sub(lambda m: self._map.get(m.group(0).casefold(), m.group(0)), norm)

    def stt_keywords(self) -> list:
        """The terms, for STT keyword boosting. Passed to a provider only where it supports keywords. [TO CONFIRM per provider]"""
        seen: list = []
        for t in self._terms:
            if t not in seen:
                seen.append(t)
        return seen


EMPTY = Lexicon({}, "")


def make_lexicon_transform(get_lexicon: Callable[[], Optional[Lexicon]]) -> Callable[[AsyncIterable[str]], AsyncIterator[str]]:
    """A `tts_text_transforms` entry. Holds back only the trailing partial word, so a term split across streamed chunks is matched
    whole. Fails open: any error passes the text through unchanged."""

    def _apply(piece: str) -> str:
        try:
            lex = get_lexicon()
            return lex.apply(piece) if lex is not None else piece
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_LEXICON_FAILED")
            return piece

    async def transform(text: AsyncIterable[str]) -> AsyncIterator[str]:
        buffer = ""
        async for chunk in text:
            buffer += chunk
            cut = 0
            for i in range(len(buffer) - 1, -1, -1):
                if buffer[i].isspace():
                    cut = i + 1
                    break
            if cut:
                safe, buffer = buffer[:cut], buffer[cut:]
                yield _apply(safe)
        if buffer:
            yield _apply(buffer)

    return transform


class LexiconStore:
    """Per-tenant cache of lexicons over a fetch function `fetch(tenant_id) -> (version, entries)`. Fails open."""

    def __init__(self, fetch: Callable, ttl_s: float = 30.0, clock: Callable[[], float] = time.monotonic):
        self._fetch = fetch
        self._ttl = ttl_s
        self._clock = clock
        self._cache: dict = {}  # tenant -> (Lexicon, fetched_at)

    def get(self, tenant_id) -> Lexicon:
        if tenant_id is None:
            return EMPTY
        key = str(tenant_id)
        now = self._clock()
        cached = self._cache.get(key)
        if cached is not None and now - cached[1] < self._ttl:
            return cached[0]
        try:
            version, entries = self._fetch(tenant_id)
            lex = cached[0] if cached is not None and cached[0].version == version else Lexicon(entries, version)
        except Exception:
            logger.warning("LIVEKIT_DYNAMICS_LEXICON_FETCH_FAILED tenant=%s", key)
            lex = cached[0] if cached is not None else EMPTY
        self._cache[key] = (lex, now)
        return lex
