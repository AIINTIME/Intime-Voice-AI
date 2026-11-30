"""Barge-in helpers (H17 S5): history truncation to the words actually heard, the backchannel filter, and stop-time measurement.

Spike result (LiveKit Agents 1.8.2, read from the installed source, 30 Nov 2026):
  * On interruption the SDK already stores the SYNCHRONIZED TRANSCRIPT in history, not the full reply
    (agent_activity.py, "use synchronized transcript when available after interruption"). It is on by default here, because
    worker.py starts the session with default room options and RoomIO enables the TranscriptSynchronizer unless
    sync_transcription is False.
  * That transcript is an ESTIMATE: words are released at a syllable rate scaled to the audio duration
    (transcription/synchronizer.py). Each word is released about half-way through its own estimated time. A word that is only
    partly played can therefore be kept.
  * TTS word timestamps (use_tts_aligned_transcript) would make it exact. Nothing in this repo enables it, and which TTS
    providers support it is NOT verified. [TO CONFIRM with Swapnil]
So truncate_to_played is the exact word rule for any played-character count, and the safety net if a count comes from TTS
timing or playback position. This module does not rewrite the SDK's history.
"""

from __future__ import annotations

import math
import time
import unicodedata
from typing import Callable, Optional

from app.dynamics.config import DynamicsConfig, get_config


def _is_word_char(ch: str) -> bool:
    """Not a space and not punctuation. Combining vowel signs (Hindi, Bengali) are word characters, so a cut between a letter and its
    vowel sign counts as the middle of a word."""
    return not ch.isspace() and not unicodedata.category(ch).startswith("P")


def truncate_to_played(text: str, played_chars: int) -> str:
    """The part of `text` the caller heard, as whole words. Fully played text keeps its last word. A cut on a word boundary keeps
    the last word. A cut inside a word drops only that word."""
    if not isinstance(text, str) or played_chars is None or played_chars <= 0:
        return ""
    if played_chars >= len(text):
        return text
    prefix = text[:played_chars]
    if not _is_word_char(text[played_chars - 1]) or not _is_word_char(text[played_chars]):
        return prefix.rstrip()
    i = len(prefix)
    while i > 0 and _is_word_char(prefix[i - 1]):
        i -= 1
    return prefix[:i].rstrip()


def _tokens(text: str) -> list:
    out = []
    for raw in unicodedata.normalize("NFC", text or "").lower().split():
        start, end = 0, len(raw)
        while start < end and unicodedata.category(raw[start]).startswith("P"):
            start += 1
        while end > start and unicodedata.category(raw[end - 1]).startswith("P"):
            end -= 1
        if raw[start:end]:
            out.append(raw[start:end])
    return out


def is_backchannel(
    text: str, agent_speaking: bool, agent_text_recent: Optional[str], config: Optional[DynamicsConfig] = None
) -> bool:
    """True for caller sounds that must not count as a barge-in: empty or noise text always; while the agent is speaking also a
    short run of backchannel words ("hmm", "haan") and an echo of the agent's own words. Anything else is real speech."""
    cfg = config or get_config()
    norm = unicodedata.normalize("NFC", text or "").strip().lower()
    if not norm or norm in cfg.noise_markers:
        return True
    tokens = _tokens(norm)
    if not tokens:
        return True
    if not agent_speaking:
        return False
    if len(tokens) <= cfg.backchannel_max_tokens and all(t in cfg.backchannel_words for t in tokens):
        return True
    if agent_text_recent and len(tokens) >= cfg.echo_min_tokens:
        heard = set(_tokens(agent_text_recent))
        matched = sum(1 for t in tokens if t in heard)
        if matched / len(tokens) >= cfg.echo_overlap_ratio:
            return True
    return False


class StopTimer:
    """Time from the caller's first speech frame to the LAST agent audio frame leaving the system. Not the time of the cancel call:
    audio already buffered keeps playing after cancel, and that is what the caller hears. Clock is injected so tests use a fake one.

    In production the "last frame out" point is the agent leaving the speaking state (audio playout finished), which the SDK
    reports. A trace point on the real audio output is [TO CONFIRM with Parna]. Until then real-call figures are Untested."""

    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self._clock = clock
        self.samples_ms: list = []
        self._speech_started_at: Optional[float] = None
        self._last_frame_at: Optional[float] = None
        self._agent_audio_active = False
        self.cancel_called_at: Optional[float] = None

    def on_agent_audio_frame_out(self) -> None:
        self._agent_audio_active = True
        self._last_frame_at = self._clock()

    def on_user_speech_start(self) -> None:
        if self._agent_audio_active and self._speech_started_at is None:
            self._speech_started_at = self._clock()

    def on_cancel_called(self) -> None:
        self.cancel_called_at = self._clock()

    def on_agent_audio_stopped(self) -> Optional[float]:
        """Closes the measurement. Returns the sample in ms, or None when the caller did not speak over the agent."""
        sample = None
        if self._speech_started_at is not None and self._last_frame_at is not None:
            sample = max(0.0, (self._last_frame_at - self._speech_started_at) * 1000.0)
            self.samples_ms.append(sample)
        self._speech_started_at = None
        self._last_frame_at = None
        self._agent_audio_active = False
        self.cancel_called_at = None
        return sample

    def p95_ms(self) -> Optional[float]:
        if not self.samples_ms:
            return None
        ordered = sorted(self.samples_ms)
        rank = math.ceil(0.95 * len(ordered) - 1e-9)
        return ordered[max(0, rank - 1)]
