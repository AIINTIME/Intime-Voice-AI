"""CallAudio: the one handle a call (and H17) uses to reach cached clips (H12).

H17 asks for a clip like this and needs to know nothing else:

    clip = await call_audio.get("haan ji", language)     # WAV bytes or None. Lookup only. Never waits for TTS.
    frames = greeting_audio.wav_to_frames(clip)           # then session.say(text, audio=frames_iter(frames))

A None means skip the acknowledgement or filler. A miss also schedules a background render so the next call has the clip.

What this module does for a call:
  * works out the tenant, the voice fingerprint and the sample rate from the agent row and its TTS object;
  * collects the agent's fixed lines (fillers from the thinking-phrase bank or the agent's own phrases, plus lines that other
    features such as H17 acknowledgements register with register_line_provider);
  * derives script_version from those lines (a content hash, so a changed line is a new version, no purge needed);
  * in the background renders any missing clip once per process, then loads the clips into hot memory;
  * logs one counters-only summary line when the call ends.

Nothing here may delay or break a call. Every step fails open: no clip, no cached audio, the caller speaks live as before.

[TO CONFIRM] script_version is a content hash because the repo has no script model or version column.
[TO CONFIRM] Acknowledgement wording is H17's. This module renders only what a provider registers. Filler wording is the existing
unreviewed bank in app/livekit/thinking_phrases.py.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
from typing import Any, Callable, Optional

from app.config import settings
from app.tts.audio_cache import AudioCache, RenderTarget, ScriptSpec, Synthesizer
from app.tts.voice_fingerprint import voice_fingerprint

logger = logging.getLogger("audio_cache")

LineProvider = Callable[[Any], "dict[str, list[str]]"]  # (agent_row) -> {language_key: [lines]}

_providers: list[LineProvider] = []
# (tenant, script_version, voice, sample_rate) already rendered or in progress in this process
_prerendered: set = set()
_DEFAULT = object()


# ---------------------------------------------------------------------------------------------
# Fixed-line registry
# ---------------------------------------------------------------------------------------------
def register_line_provider(fn: LineProvider) -> None:
    """Features register the fixed lines they will ask for (H17: acknowledgements and fillers keyed by language)."""
    _providers.append(fn)


def clear_line_providers() -> None:
    _providers.clear()


def line_provider_registered(fn: LineProvider) -> bool:
    return fn in _providers


def _agent_language_key(agent_row) -> Optional[str]:
    from app.livekit import thinking_phrases

    return thinking_phrases.resolve_language(
        getattr(agent_row, "primary_language", None),
        getattr(agent_row, "languages", None),
        getattr(agent_row, "stt_language", None),
    )


def _filler_lines(agent_row) -> "dict[str, list[str]]":
    from app.livekit import thinking_phrases as tp

    if not getattr(agent_row, "thinking_phrases_enabled", False):
        return {}
    language = _agent_language_key(agent_row)
    if not language:
        return {}
    custom = [p.strip() for p in (getattr(agent_row, "thinking_phrases_custom", None) or []) if p and p.strip()]
    if custom:
        return {language: custom}
    bank = tp.BANK.get(language)
    if not bank:
        return {}
    tiers = bank.get(getattr(agent_row, "formality_level", None) or "medium") or bank["medium"]
    index = tp._VERBOSITY_INDEX.get(getattr(agent_row, "verbosity_level", None) or "medium", 1)
    return {language: list(tiers[index])}


def fixed_lines_for_agent(agent_row) -> "dict[str, list[str]]":
    """Every fixed line this agent may ask the cache for, by language key. Deduplicated, order kept. A provider that raises is
    skipped. Lines that are not cacheable (a digit, a price word) are still listed here: prerender skips and reports them."""
    merged: dict[str, list[str]] = {}

    def add(lines: "dict[str, list[str]]") -> None:
        for language, items in (lines or {}).items():
            bucket = merged.setdefault(language, [])
            for text in items or []:
                if isinstance(text, str) and text.strip() and text not in bucket:
                    bucket.append(text)

    add(_filler_lines(agent_row))
    for provider in list(_providers):
        try:
            add(provider(agent_row))
        except Exception:
            logger.warning("AUDIO_CACHE_LINE_PROVIDER_FAILED")
    return {k: v for k, v in merged.items() if v}


def script_version_for(lines_by_language: "dict[str, list[str]]") -> str:
    """Content hash of the line set. Same lines in any order give the same version. Any changed, added or removed line gives a
    new one, so old clips are unreachable without a purge."""
    canon = "|".join(f"{lang}:{'/'.join(sorted(items))}" for lang, items in sorted(lines_by_language.items()))
    return "sv1:" + hashlib.sha256(canon.encode("utf-8")).hexdigest()[:16]


# ---------------------------------------------------------------------------------------------
# Synthesizer over the agent's own TTS object
# ---------------------------------------------------------------------------------------------
def make_synthesizer(tts) -> Synthesizer:
    """Wraps greeting_audio.synthesize_wav for one agent's TTS object. The voice and sample rate arguments are fixed by that
    object, so they are accepted and ignored. No vendor SDK is called here: the TTS object is the provider adapter."""

    async def synth(text: str, *, language: str, voice: str, sample_rate: int) -> Optional[bytes]:
        from app.livekit import greeting_audio

        return await greeting_audio.synthesize_wav(tts, text, language)

    return synth


# ---------------------------------------------------------------------------------------------
# The handle
# ---------------------------------------------------------------------------------------------
class CallAudio:
    def __init__(
        self,
        cache: AudioCache,
        *,
        tenant_id: str,
        call_id,
        voice: str,
        sample_rate: int,
        agent_language: Optional[str],
        script_version: str,
        lines: "dict[str, list[str]]",
        synth: Synthesizer,
    ):
        self.cache = cache
        self.tenant_id = tenant_id
        self.call_id = call_id
        self.voice = voice
        self.sample_rate = sample_rate
        self.agent_language = agent_language
        self.script_version = script_version
        self.lines = lines
        self._synth = synth
        self._task: Optional[asyncio.Task] = None

    # ---- background: render once, then warm ----------------------------------------------
    def start(self, *, prerender: bool = True) -> None:
        self._task = asyncio.ensure_future(self._background(prerender))

    async def _background(self, prerender: bool) -> None:
        try:
            scope = (self.tenant_id, self.script_version, self.voice, self.sample_rate)
            if prerender and self.lines and scope not in _prerendered:
                _prerendered.add(scope)
                spec = ScriptSpec(
                    self.tenant_id, self.script_version, self.lines, [RenderTarget(self.voice, self.sample_rate)]
                )
                report = await self.cache.prerender_fixed_lines(spec, synth=self._synth)
                logger.info(
                    "AUDIO_CACHE_PRERENDER call=%s tenant=%s rendered=%d already_cached=%d skipped=%d failed=%d",
                    self.call_id, self.tenant_id, report.rendered, report.already_cached, len(report.skipped), report.failed,
                )
                if report.failed:
                    _prerendered.discard(scope)  # retry on a later call
            for language, items in self.lines.items():
                await self.cache.warm_hot(
                    self.tenant_id, self.script_version, self.voice, language, self.sample_rate, items
                )
        except Exception:
            logger.warning("AUDIO_CACHE_CALL_SETUP_FAILED call=%s tenant=%s", self.call_id, self.tenant_id)

    async def ready(self) -> None:
        """Wait for the background setup. For tests and shutdown. A call never waits on this."""
        if self._task is not None:
            with contextlib.suppress(Exception):
                await asyncio.shield(self._task)

    # ---- what H17 calls ---------------------------------------------------------------------
    def _language_key(self, language: Optional[str]) -> Optional[str]:
        from app.livekit import thinking_phrases

        if not language:
            return self.agent_language
        return thinking_phrases.resolve_language(language, None, None)

    async def get(self, text: str, language: Optional[str] = None, *, fixed: bool = True) -> Optional[bytes]:
        """WAV bytes for a fixed line, or None. Lookup only. `language` may be a code ("hi") or a name ("hindi"); an unknown
        language returns None, never a clip in the wrong language. Never raises."""
        try:
            key = self._language_key(language)
            if not key:
                return None
            return await self.cache.get_clip(
                self.tenant_id, self.script_version, self.voice, key, self.sample_rate, text,
                fixed=fixed, call_id=self.call_id, synth=self._synth,
            )
        except Exception:
            logger.warning("AUDIO_CACHE_GET_FAILED call=%s", self.call_id)
            return None

    def finish(self) -> dict:
        """Call end: stop background setup, log one counters-only summary line, return the summary."""
        if self._task is not None and not self._task.done():
            self._task.cancel()
        return self.cache.finish_call(self.call_id, self.tenant_id)


def start_call_audio(
    agent_row,
    tts,
    call_id,
    *,
    cache: Any = _DEFAULT,
    synth: Optional[Synthesizer] = None,
    lexicon_version: str = "",
    prerender: bool = True,
) -> Optional[CallAudio]:
    """Build the handle for one call and start background setup. None (call proceeds as today) when the flag is off, there is no
    cache, no tenant, no TTS object or no known sample rate. Must be called from inside the event loop. Never raises."""
    try:
        if not settings.audio_cache_enabled:
            return None
        if cache is _DEFAULT:
            from app.tts.runtime import get_audio_cache

            cache = get_audio_cache()
        tenant_id = getattr(agent_row, "tenant_id", None)
        sample_rate = getattr(tts, "sample_rate", None) if tts is not None else None
        if cache is None or not tenant_id or tts is None or not sample_rate:
            return None
        lines = fixed_lines_for_agent(agent_row)
        handle = CallAudio(
            cache,
            tenant_id=str(tenant_id),
            call_id=call_id,
            voice=voice_fingerprint(agent_row, lexicon_version=lexicon_version),
            sample_rate=int(sample_rate),
            agent_language=_agent_language_key(agent_row),
            script_version=script_version_for(lines),
            lines=lines,
            synth=synth or make_synthesizer(tts),
        )
        handle.start(prerender=prerender)
        return handle
    except Exception:
        logger.warning("AUDIO_CACHE_CALL_AUDIO_FAILED call=%s", call_id)
        return None
