"""H12 audio cache (C2): fixed lines are turned into audio once, stored encrypted per tenant and replayed.

What may be cached: fixed lines only (greeting, disclosure, consent, close, acknowledgements, fillers). Never audio that holds a
digit in any script, an amount or currency word, a date word, a placeholder or a caller name. Those are spoken live.

Call path rules (S1):
  * get_clip is LOOKUP ONLY. A miss returns None. It never waits for live TTS. A render for next time is scheduled in the
    background and never awaited by the lookup.
  * Lookup order: hot memory, Redis key map, storage plus decrypt. The storage step has a hard timeout.
  * Every failure (stale map entry, deleted file, bad decrypt, storage error, timeout) is a miss. Nothing here raises.

Privacy rules:
  * The tenant is in the key, the storage path and the encryption key.
  * Redis holds only the key-to-location map. Audio is encrypted before it leaves this module.
  * A zero-retention tenant caches fixed lines only, in the fixed-line store, never in the client's storage.
  * Logs hold keys, tenant ids and counters. Never line text, never audio.

Ports (small interfaces, [TO CONFIRM] with their owners): StorageAdapter, KeyMap, ClipCrypto (app/tts/clip_crypto.py), Synthesizer.
The cache never calls a vendor SDK. Live synthesis comes from an injected callable.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import unicodedata
from collections import Counter, OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Awaitable, Callable, Optional, Protocol

from app.tts.clip_crypto import ClipCryptoError, ClipKeyMissing

logger = logging.getLogger("audio_cache")

_CONFIG_PATH = Path(__file__).with_name("audio_cache_config.json")


# ---------------------------------------------------------------------------------------------
# Config (versioned JSON next to this module)
# ---------------------------------------------------------------------------------------------
def _nfc_set(words) -> frozenset[str]:
    return frozenset(unicodedata.normalize("NFC", w).lower() for w in words)


@dataclass(frozen=True)
class CacheConfig:
    version: int
    map_ttl_s: int
    lookup_timeout_s: float
    render_timeout_s: float
    render_lock_ttl_s: int
    hot_max_bytes: int
    tenant_prefix: str
    fixed_prefix: str
    symbols: frozenset[str]
    blocked_words: frozenset[str]  # amount words and date words, all languages, NFC and lower case
    cost_per_1k_chars_inr: Optional[float] = None  # None = unknown: saved rupees are not reported, never guessed


def load_config(path: Path = _CONFIG_PATH) -> CacheConfig:
    raw = json.loads(path.read_text(encoding="utf-8"))
    words: list[str] = []
    for group in ("amount_words", "date_words"):
        for lang_words in raw[group].values():
            words.extend(lang_words)
    return CacheConfig(
        version=int(raw["version"]),
        map_ttl_s=int(raw["map_ttl_days"]) * 86400,
        lookup_timeout_s=int(raw["lookup_timeout_ms"]) / 1000.0,
        render_timeout_s=float(raw["render_timeout_s"]),
        render_lock_ttl_s=int(raw["render_lock_ttl_s"]),
        hot_max_bytes=int(raw["hot_max_bytes"]),
        tenant_prefix=raw["tenant_prefix"],
        fixed_prefix=raw["fixed_prefix"],
        symbols=frozenset(raw["symbols"]),
        blocked_words=_nfc_set(words),
        cost_per_1k_chars_inr=(
            float(raw["cost_per_1k_chars_inr"]) if raw.get("cost_per_1k_chars_inr") is not None else None
        ),
    )


_CONFIG = load_config()


# ---------------------------------------------------------------------------------------------
# normalise, is_cacheable, cache_key
# ---------------------------------------------------------------------------------------------
_WS = re.compile(r"\s+")
_MIN_PREFIX_LEN = 3  # an Indic word shorter than this must match exactly, so "মে" (May) does not catch every word starting with it


def normalise(text: str) -> str:
    """Unicode NFC, lower case, collapsed whitespace, no leading or trailing space."""
    return _WS.sub(" ", unicodedata.normalize("NFC", text)).strip().lower()


def _strip_punct(token: str) -> str:
    start, end = 0, len(token)
    while start < end and unicodedata.category(token[start]).startswith("P"):
        start += 1
    while end > start and unicodedata.category(token[end - 1]).startswith("P"):
        end -= 1
    return token[start:end]


def _is_ascii(token: str) -> bool:
    return all(ord(c) < 128 for c in token)


def _blocked(token: str, blocked: frozenset[str]) -> bool:
    if token in blocked:
        return True
    if _is_ascii(token):
        return token.endswith("s") and token[:-1] in blocked  # lakhs, dirhams, sundays
    # Hindi and Bengali add suffixes ("শনিবারে", "জানুয়ারিতে"). Prefix match, but only for words long enough to be safe.
    return any(len(w) >= _MIN_PREFIX_LEN and token.startswith(w) for w in blocked if not _is_ascii(w))


def is_cacheable(text: str, *, has_caller_name: bool = False, config: CacheConfig | None = None) -> bool:
    """False for any digit (any script), amount or currency word or symbol, date word, brace placeholder, caller name or empty text.
    When in doubt the answer is False: the line is spoken live. Whole-token matching, so a word hidden inside a longer word is
    not a hit. Tokens are split on whitespace, not on regex word boundaries (those cut Hindi words at vowel signs)."""
    cfg = config or _CONFIG
    if has_caller_name:
        return False
    norm = normalise(text)
    if not norm:
        return False
    if "{" in norm or "}" in norm:
        return False
    for ch in norm:
        if unicodedata.category(ch)[0] == "N":  # Nd, Nl, No: every digit and numeral form in every script
            return False
        if ch in cfg.symbols:
            return False
    for raw in norm.split(" "):
        token = _strip_punct(raw)
        if token and _blocked(token, cfg.blocked_words):
            return False
    return True


def cache_key(tenant_id, script_version: str, voice: str, language: str, sample_rate: int, text: str) -> str:
    """'tts:{tenant_id}:' plus sha256 of 'tenant|script_version|voice|language|sample_rate|normalised_text'.
    `voice` should be a voice fingerprint: provider, voice id, pinned model set, tuning, normaliser and lexicon version, so
    any change that alters how the line sounds yields a new key [TO CONFIRM with the H12 owner]."""
    tenant = str(tenant_id)
    payload = "|".join([tenant, str(script_version), str(voice), str(language), str(sample_rate), normalise(text)])
    return f"tts:{tenant}:{hashlib.sha256(payload.encode('utf-8')).hexdigest()}"


# ---------------------------------------------------------------------------------------------
# Ports
# ---------------------------------------------------------------------------------------------
class StorageAdapter(Protocol):
    async def put(self, path: str, data: bytes) -> None: ...
    async def get(self, path: str) -> Optional[bytes]: ...
    async def delete(self, path: str) -> None: ...
    async def delete_prefix(self, prefix: str) -> int: ...


class KeyMap(Protocol):
    async def get(self, key: str) -> Optional[str]: ...
    async def set(self, key: str, location: str, ttl_s: int, tenant_id: str) -> None: ...
    async def delete(self, key: str, tenant_id: str) -> None: ...
    async def purge_tenant(self, tenant_id: str) -> list[str]: ...
    # optional: async def try_lock(self, key: str, ttl_s: int) -> bool


class ClipCryptoPort(Protocol):
    def encrypt(self, tenant_id, data: bytes) -> bytes: ...
    def decrypt(self, tenant_id, blob: bytes) -> bytes: ...


# Live synthesis for one voice target. Returns audio bytes or None. Supplied by the caller (wraps the agent's TTS object).
Synthesizer = Callable[..., Awaitable[Optional[bytes]]]  # (text, *, language, voice, sample_rate)


# ---------------------------------------------------------------------------------------------
# Script and reports
# ---------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class RenderTarget:
    voice: str  # voice fingerprint
    sample_rate: int


@dataclass(frozen=True)
class ScriptSpec:
    tenant_id: str
    script_version: str
    lines_by_language: dict
    targets: list


@dataclass(frozen=True)
class SkippedLine:
    text_index: int
    language: str
    reason: str


@dataclass
class PrerenderReport:
    rendered: int = 0
    already_cached: int = 0
    failed: int = 0
    skipped: list = field(default_factory=list)


@dataclass(frozen=True)
class SpeakResult:
    audio: Optional[bytes]
    cached: bool
    stored: bool


_FIXED = "fixed:"
_TENANT = "tenant:"


# ---------------------------------------------------------------------------------------------
# The cache
# ---------------------------------------------------------------------------------------------
class AudioCache:
    def __init__(
        self,
        *,
        storage: StorageAdapter,
        keymap: KeyMap,
        crypto: ClipCryptoPort,
        fixed_storage: Optional[StorageAdapter] = None,
        synth: Optional[Synthesizer] = None,
        is_zero_retention: Optional[Callable[[str], bool]] = None,
        config: Optional[CacheConfig] = None,
        hot_max_bytes: Optional[int] = None,
        lookup_timeout_s: Optional[float] = None,
        ttl_s: Optional[int] = None,
        render_on_miss: bool = True,
        cost_per_1k_chars_inr: Optional[float] = None,
    ):
        self._cfg = config or _CONFIG
        self._cost = cost_per_1k_chars_inr if cost_per_1k_chars_inr is not None else self._cfg.cost_per_1k_chars_inr
        self.storage = storage
        self.fixed_storage = fixed_storage or storage
        self.keymap = keymap
        self.crypto = crypto
        self.synth = synth
        self._zero = is_zero_retention or (lambda _tenant: False)
        self._hot_max = self._cfg.hot_max_bytes if hot_max_bytes is None else hot_max_bytes
        self._timeout = self._cfg.lookup_timeout_s if lookup_timeout_s is None else lookup_timeout_s
        self._ttl = self._cfg.map_ttl_s if ttl_s is None else ttl_s
        self.render_on_miss = render_on_miss
        self.stats: Counter = Counter()  # whole process
        self.tenant_stats: dict[str, Counter] = {}
        self.call_stats: dict[str, Counter] = {}
        self._hot: "OrderedDict[str, bytes]" = OrderedDict()
        self._hot_total = 0
        self._renders: dict[str, asyncio.Task] = {}

    # ---- counters (numbers only, never line text) ------------------------------------------
    def _bump(self, name: str, n: int = 1, *, tenant: Optional[str] = None, call: Optional[str] = None) -> None:
        self.stats[name] += n
        if tenant is not None:
            self.tenant_stats.setdefault(str(tenant), Counter())[name] += n
        if call is not None:
            self.call_stats.setdefault(str(call), Counter())[name] += n

    def _summary(self, counter: Counter) -> dict:
        keys = ("hit", "miss", "hot_hit", "stale", "timeout", "error", "refused", "stored", "rendered", "live_chars", "cached_chars")
        out = {k: int(counter.get(k, 0)) for k in keys}
        total = out["live_chars"] + out["cached_chars"]
        out["cached_share_pct"] = round(100.0 * out["cached_chars"] / total, 2) if total else 0.0
        out["saved_inr"] = (out["cached_chars"] / 1000.0 * self._cost) if self._cost is not None else None
        return out

    def snapshot(self, *, tenant_id=None, call_id=None) -> dict:
        """Counters for the whole process, one tenant or one call. Unknown ids give zeroes. saved_inr is None until a cost rate
        is configured (cost_per_1k_chars_inr)."""
        if call_id is not None:
            return self._summary(self.call_stats.get(str(call_id), Counter()))
        if tenant_id is not None:
            return self._summary(self.tenant_stats.get(str(tenant_id), Counter()))
        return self._summary(self.stats)

    @staticmethod
    def _fmt(summary: dict) -> str:
        saved = "n/a" if summary["saved_inr"] is None else f"{summary['saved_inr']:.4f}"
        return (
            f"hit={summary['hit']} miss={summary['miss']} hot_hit={summary['hot_hit']} stale={summary['stale']} "
            f"timeout={summary['timeout']} error={summary['error']} live_chars={summary['live_chars']} "
            f"cached_chars={summary['cached_chars']} cached_share_pct={summary['cached_share_pct']} saved_inr={saved}"
        )

    def finish_call(self, call_id, tenant_id) -> dict:
        """One log line for the call (counters only), then forget the call's counters. A call that never touched the cache logs
        nothing. Returns the summary either way."""
        counter = self.call_stats.pop(str(call_id), None)
        summary = self._summary(counter if counter is not None else Counter())
        if counter:
            logger.info("AUDIO_CACHE_CALL_SUMMARY call=%s tenant=%s %s", call_id, tenant_id, self._fmt(summary))
        return summary

    def log_tenant_stats(self, tenant_id) -> dict:
        """One log line with a tenant's running totals (hit, miss, characters, saved rupees). Counters only."""
        summary = self.snapshot(tenant_id=tenant_id)
        logger.info("AUDIO_CACHE_TENANT_STATS tenant=%s %s", tenant_id, self._fmt(summary))
        return summary

    # ---- hot memory ------------------------------------------------------------------------
    def hot_bytes(self) -> int:
        return self._hot_total

    def _hot_put(self, key: str, audio: bytes) -> None:
        if len(audio) > self._hot_max:
            return
        old = self._hot.pop(key, None)
        if old is not None:
            self._hot_total -= len(old)
        self._hot[key] = audio
        self._hot_total += len(audio)
        while self._hot_total > self._hot_max and self._hot:
            _k, evicted = self._hot.popitem(last=False)
            self._hot_total -= len(evicted)

    def _hot_get(self, key: str) -> Optional[bytes]:
        audio = self._hot.get(key)
        if audio is not None:
            self._hot.move_to_end(key)
        return audio

    def _hot_drop_tenant(self, tenant_id: str) -> None:
        prefix = f"tts:{tenant_id}:"
        for k in [k for k in self._hot if k.startswith(prefix)]:
            self._hot_total -= len(self._hot.pop(k))

    # ---- paths -----------------------------------------------------------------------------
    @staticmethod
    def _path(tenant_id: str, key: str, fixed: bool) -> str:
        base = f"{tenant_id}/tts/{key}.enc"
        return f"fixed/{base}" if fixed else base

    def _store_for(self, location: str) -> tuple[StorageAdapter, str]:
        if location.startswith(_FIXED):
            return self.fixed_storage, location[len(_FIXED):]
        if location.startswith(_TENANT):
            return self.storage, location[len(_TENANT):]
        raise ValueError("unknown location")

    def _is_zero_retention(self, tenant_id: str) -> bool:
        try:
            return bool(self._zero(tenant_id))
        except Exception:
            logger.warning("AUDIO_CACHE_ZERO_RETENTION_LOOKUP_FAILED tenant=%s treated_as_zero_retention", tenant_id)
            return True  # unknown means the safe side

    # ---- lookup ----------------------------------------------------------------------------
    async def _stale(self, key: str, tenant_id: str, call_id=None) -> None:
        self._bump("stale", tenant=tenant_id, call=call_id)
        logger.info("AUDIO_CACHE_STALE tenant=%s key=%s", tenant_id, key)
        try:
            await self.keymap.delete(key, tenant_id)
        except Exception:
            logger.warning("AUDIO_CACHE_STALE_DELETE_FAILED tenant=%s key=%s", tenant_id, key)

    async def _lookup(self, key: str, tenant_id: str, call_id=None) -> Optional[bytes]:
        """Key map, then storage, then decrypt. None on any problem. Cleans a stale entry."""
        try:
            location = await self.keymap.get(key)
        except Exception:
            self._bump("error", tenant=tenant_id, call=call_id)
            logger.warning("AUDIO_CACHE_KEYMAP_ERROR tenant=%s", tenant_id)
            return None
        if not location:
            return None
        try:
            store, path = self._store_for(location)
            blob = await store.get(path)
        except Exception:
            self._bump("error", tenant=tenant_id, call=call_id)
            logger.warning("AUDIO_CACHE_STORAGE_ERROR tenant=%s key=%s", tenant_id, key)
            return None
        if blob is None:
            await self._stale(key, tenant_id, call_id)
            return None
        try:
            audio = self.crypto.decrypt(tenant_id, blob)
        except ClipKeyMissing:
            self._bump("error", tenant=tenant_id, call=call_id)
            logger.warning("AUDIO_CACHE_KEY_MISSING tenant=%s", tenant_id)
            return None
        except ClipCryptoError:
            await self._stale(key, tenant_id, call_id)
            return None
        self._hot_put(key, audio)
        return audio

    async def _find_ex(self, key: str, tenant_id: str, call_id=None) -> tuple[Optional[bytes], bool]:
        """Hot memory, then the bounded storage lookup. Returns (audio or None, timed_out). Never raises."""
        audio = self._hot_get(key)
        if audio is not None:
            self._bump("hot_hit", tenant=tenant_id, call=call_id)
            return audio, False
        try:
            return await asyncio.wait_for(self._lookup(key, tenant_id, call_id), timeout=self._timeout), False
        except asyncio.TimeoutError:
            self._bump("timeout", tenant=tenant_id, call=call_id)
            logger.info("AUDIO_CACHE_LOOKUP_TIMEOUT tenant=%s key=%s", tenant_id, key)
            return None, True
        except Exception:
            self._bump("error", tenant=tenant_id, call=call_id)
            logger.warning("AUDIO_CACHE_LOOKUP_ERROR tenant=%s key=%s", tenant_id, key)
            return None, False

    async def _find(self, key: str, tenant_id: str, call_id=None) -> Optional[bytes]:
        return (await self._find_ex(key, tenant_id, call_id))[0]

    def _served(self, text: str, tenant: str, call_id=None) -> None:
        self._bump("hit", tenant=tenant, call=call_id)
        self._bump("cached_chars", len(text), tenant=tenant, call=call_id)

    async def get_clip(
        self,
        tenant_id,
        script_version: str,
        voice: str,
        language: str,
        sample_rate: int,
        text: str,
        *,
        fixed: bool = False,
        call_id=None,
        synth: Optional[Synthesizer] = None,
    ) -> Optional[bytes]:
        """Audio for a fixed line, or None. LOOKUP ONLY: never calls live TTS, never waits for it. On a miss a render for next
        time is scheduled in the background. `fixed` tells that background render which store to use."""
        tenant = str(tenant_id)
        if not is_cacheable(text, config=self._cfg):
            return None
        key = cache_key(tenant, script_version, voice, language, sample_rate, text)
        audio, timed_out = await self._find_ex(key, tenant, call_id)
        if audio is not None:
            self._served(text, tenant, call_id)
            return audio
        self._bump("miss", tenant=tenant, call=call_id)
        if self.render_on_miss and not timed_out:
            self.enqueue_render(tenant, script_version, voice, language, sample_rate, text, fixed=fixed, synth=synth)
        return None

    async def warm_hot(self, tenant_id, script_version: str, voice: str, language: str, sample_rate: int, lines: list[str]) -> int:
        """Load the given lines into hot memory (call setup). Returns how many were found. Misses are not rendered here."""
        tenant = str(tenant_id)
        found = 0
        for text in lines:
            if not is_cacheable(text, config=self._cfg):
                continue
            key = cache_key(tenant, script_version, voice, language, sample_rate, text)
            if await self._find(key, tenant) is not None:
                found += 1
        return found

    # ---- store -----------------------------------------------------------------------------
    async def store_clip(
        self,
        tenant_id,
        script_version: str,
        voice: str,
        language: str,
        sample_rate: int,
        text: str,
        audio: bytes,
        *,
        fixed: bool = False,
        has_caller_name: bool = False,
    ) -> bool:
        """Encrypt and store a clip. False (nothing stored) for an uncacheable line, or a non-fixed line of a zero-retention
        tenant, or any error."""
        tenant = str(tenant_id)
        if not audio or not is_cacheable(text, has_caller_name=has_caller_name, config=self._cfg):
            self._bump("refused", tenant=tenant)
            return False
        if not fixed and self._is_zero_retention(tenant):
            self._bump("refused", tenant=tenant)
            return False
        key = cache_key(tenant, script_version, voice, language, sample_rate, text)
        path = self._path(tenant, key, fixed)
        try:
            blob = self.crypto.encrypt(tenant, audio)
            store = self.fixed_storage if fixed else self.storage
            await store.put(path, blob)
            await self.keymap.set(key, (_FIXED if fixed else _TENANT) + path, self._ttl, tenant)
        except Exception:
            self._bump("error", tenant=tenant)
            logger.warning("AUDIO_CACHE_STORE_FAILED tenant=%s key=%s", tenant, key)
            return False
        self._hot_put(key, audio)
        self._bump("stored", tenant=tenant)
        return True

    # ---- render ----------------------------------------------------------------------------
    def enqueue_render(
        self,
        tenant_id,
        script_version: str,
        voice: str,
        language: str,
        sample_rate: int,
        text: str,
        *,
        fixed: bool = False,
        synth: Optional[Synthesizer] = None,
    ) -> bool:
        """Schedule a background render so the next lookup hits. One render per key per process, plus a cross-worker lock when
        the key map offers one. Returns True when a task was scheduled."""
        tenant = str(tenant_id)
        use = synth or self.synth  # a per-call synthesizer (the agent's own TTS) wins over the shared one
        if use is None or not is_cacheable(text, config=self._cfg):
            return False
        key = cache_key(tenant, script_version, voice, language, sample_rate, text)
        if key in self._renders:
            return False
        task = asyncio.ensure_future(
            self._render(tenant, script_version, voice, language, sample_rate, text, fixed, key, use)
        )
        self._renders[key] = task
        task.add_done_callback(lambda _t, k=key: self._renders.pop(k, None))
        return True

    async def _render(self, tenant, script_version, voice, language, sample_rate, text, fixed, key, synth) -> None:
        try:
            lock = getattr(self.keymap, "try_lock", None)
            if lock is not None and not await lock(key, self._cfg.render_lock_ttl_s):
                self._bump("render_skipped_locked", tenant=tenant)
                return
            audio = await asyncio.wait_for(
                synth(text, language=language, voice=voice, sample_rate=sample_rate), timeout=self._cfg.render_timeout_s
            )
            if audio and await self.store_clip(
                tenant, script_version, voice, language, sample_rate, text, audio, fixed=fixed
            ):
                self._bump("rendered", tenant=tenant)
        except Exception:
            self._bump("render_failed", tenant=tenant)
            logger.warning("AUDIO_CACHE_RENDER_FAILED tenant=%s key=%s", tenant, key)

    async def drain_renders(self) -> None:
        """Wait for scheduled renders. For tests and graceful shutdown. The call path never uses this."""
        while self._renders:
            await asyncio.gather(*list(self._renders.values()), return_exceptions=True)

    # ---- prerender (deploy time) -----------------------------------------------------------
    async def prerender_fixed_lines(self, spec: ScriptSpec, synth: Optional[Synthesizer] = None) -> PrerenderReport:
        """Render every fixed line, acknowledgement and filler in the script for each voice target. Lines that fail
        is_cacheable are skipped and reported once. Existing clips are not rendered again."""
        report = PrerenderReport()
        use = synth or self.synth
        tenant = str(spec.tenant_id)
        for language, lines in spec.lines_by_language.items():
            for index, text in enumerate(lines):
                if not is_cacheable(text, config=self._cfg):
                    report.skipped.append(SkippedLine(index, language, "not_cacheable"))
                    continue
                for target in spec.targets:
                    key = cache_key(tenant, spec.script_version, target.voice, language, target.sample_rate, text)
                    if await self._find(key, tenant) is not None:
                        report.already_cached += 1
                        continue
                    if use is None:
                        report.failed += 1
                        continue
                    try:
                        audio = await use(
                            text, language=language, voice=target.voice, sample_rate=target.sample_rate
                        )
                    except Exception:
                        audio = None
                    if audio and await self.store_clip(
                        tenant, spec.script_version, target.voice, language, target.sample_rate, text, audio, fixed=True
                    ):
                        report.rendered += 1
                    else:
                        report.failed += 1
        return report

    # ---- speak (cacheable safe lines) ------------------------------------------------------
    async def speak(
        self,
        tenant_id,
        script_version: str,
        voice: str,
        language: str,
        sample_rate: int,
        text: str,
        *,
        fixed: bool = False,
        has_caller_name: bool = False,
        call_id=None,
    ) -> SpeakResult:
        """Audio for a line: cached copy if there is one, else live synthesis and store. An uncacheable line is always live and
        never stored. Counts live and cached characters."""
        tenant = str(tenant_id)
        cacheable = is_cacheable(text, has_caller_name=has_caller_name, config=self._cfg)
        key = cache_key(tenant, script_version, voice, language, sample_rate, text)
        if cacheable:
            audio = await self._find(key, tenant, call_id)
            if audio is not None:
                self._served(text, tenant, call_id)
                return SpeakResult(audio, True, False)
            self._bump("miss", tenant=tenant, call=call_id)
        if self.synth is None:
            return SpeakResult(None, False, False)
        try:
            audio = await self.synth(text, language=language, voice=voice, sample_rate=sample_rate)
        except Exception:
            self._bump("live_failed", tenant=tenant, call=call_id)
            logger.warning("AUDIO_CACHE_LIVE_SYNTH_FAILED tenant=%s", tenant)
            return SpeakResult(None, False, False)
        if not audio:
            return SpeakResult(None, False, False)
        self._bump("live_chars", len(text), tenant=tenant, call=call_id)
        stored = False
        if cacheable:
            stored = await self.store_clip(
                tenant, script_version, voice, language, sample_rate, text, audio, fixed=fixed, has_caller_name=has_caller_name
            )
        return SpeakResult(audio, False, stored)

    # ---- purge -----------------------------------------------------------------------------
    async def purge_tenant(self, tenant_id) -> int:
        """Remove a tenant's map entries, hot clips and stored objects (script or voice version change). Returns how many map
        entries were removed. Storage cleanup is best effort."""
        tenant = str(tenant_id)
        self._hot_drop_tenant(tenant)
        try:
            keys = await self.keymap.purge_tenant(tenant)
        except Exception:
            self._bump("error", tenant=tenant)
            logger.warning("AUDIO_CACHE_PURGE_KEYMAP_FAILED tenant=%s", tenant)
            keys = []
        for store, prefix in ((self.storage, f"{tenant}/"), (self.fixed_storage, f"fixed/{tenant}/")):
            try:
                await store.delete_prefix(prefix)
            except Exception:
                self._bump("error", tenant=tenant)
                logger.warning("AUDIO_CACHE_PURGE_STORAGE_FAILED tenant=%s", tenant)
        logger.info("AUDIO_CACHE_PURGED tenant=%s entries=%d", tenant, len(keys))
        return len(keys)
