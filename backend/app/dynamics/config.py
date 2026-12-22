"""Versioned config for conversation dynamics (H17): dynamics_config.json next to this module.

Limits, rates, windows, tier start values and word lists live in the JSON, not in code. Pure: no SDK, no DB.
[TO CONFIRM with Swapnil] The repo has no config/tiers.yaml. Tier names and the 600/550/500 start values are carried in the JSON.
"""

from __future__ import annotations

import functools
import json
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

_PATH = Path(__file__).with_name("dynamics_config.json")


def _nfc(word: str) -> str:
    return unicodedata.normalize("NFC", word).lower()


def _phrase(text: str) -> str:
    """A phrase as its words joined by one space (NFC, lower case), the same shape pause.classify builds from a caller turn."""
    return " ".join(unicodedata.normalize("NFC", text).lower().split())


@dataclass
class DynamicsConfig:
    version: int
    default_tier: str
    tiers: dict
    endpoint_min_ms: int
    endpoint_max_ms: int
    cutoff_add_ms: int
    long_wait_sub_ms: int
    long_wait_ms: int
    cutoff_resume_within_ms: int
    cutoff_agent_played_max_ms: int
    ack_min_turn_s: float
    ack_min_gap_s: float
    ack_wording: dict
    filler_min_expected_ms: int
    pacing_min: float
    pacing_max: float
    pacing_normal: float
    pacing_slow: float
    pacing_fast: float
    repeat_requests_for_slow: int
    fast_wps: float
    min_words_for_rate: int
    min_seconds_for_rate: float
    rate_smoothing: float
    repeat_phrases: tuple
    backchannel_words: frozenset
    backchannel_max_tokens: int
    noise_markers: frozenset
    echo_overlap_ratio: float
    echo_min_tokens: int
    digit_words: frozenset
    line_kind_patterns: dict  # kind -> list of compiled regex
    language_by_script: dict
    protected_line_kinds: frozenset
    no_ack_after_kinds: frozenset
    instruction_after_interruption: str
    instruction_pause: str = ""
    instruction_resume: str = ""
    pause_phrases: frozenset = frozenset()  # each phrase as its words joined by one space, lower case, NFC
    resume_phrases: frozenset = frozenset()
    pause_softeners: frozenset = frozenset()  # words dropped at either end of a turn before it is matched ("okay", "please", "ji")
    pause_max_tokens: int = 5
    pause_hold_seconds: float = 45.0  # the caller-silence prompt waits this long while a pause is active
    extra: dict = field(default_factory=dict)

    def clamp_endpoint(self, ms: float) -> int:
        return int(max(self.endpoint_min_ms, min(self.endpoint_max_ms, ms)))

    def start_endpoint_ms(self, tier: Optional[str], fallback_ms: Optional[int]) -> int:
        """The caller's starting endpoint. From the tier map when the tier is known, else the agent's own setting, else the default
        tier's value. Always inside the bounds."""
        if tier and tier in self.tiers:
            return self.clamp_endpoint(self.tiers[tier]["endpoint_ms"])
        if fallback_ms is not None:
            return self.clamp_endpoint(fallback_ms)
        return self.clamp_endpoint(self.tiers[self.default_tier]["endpoint_ms"])


def load_config(path: Optional[Path] = None) -> DynamicsConfig:
    raw = json.loads((path or _PATH).read_text(encoding="utf-8"))
    ep, ack, pace, bc = raw["endpointing"], raw["ack"], raw["pacing"], raw["backchannel"]
    pause = raw.get("pause", {})
    digit_words = frozenset(_nfc(w) for group in raw["digit_words"].values() for w in group)
    patterns = {
        kind: [re.compile(p, re.IGNORECASE) for p in plist] for kind, plist in raw["line_kinds"].items()
    }
    return DynamicsConfig(
        version=int(raw["version"]),
        default_tier=raw["default_tier"],
        tiers=raw["tiers"],
        endpoint_min_ms=int(ep["min_ms"]),
        endpoint_max_ms=int(ep["max_ms"]),
        cutoff_add_ms=int(ep["cutoff_add_ms"]),
        long_wait_sub_ms=int(ep["long_wait_sub_ms"]),
        long_wait_ms=int(ep["long_wait_ms"]),
        cutoff_resume_within_ms=int(ep["cutoff_resume_within_ms"]),
        cutoff_agent_played_max_ms=int(ep["cutoff_agent_played_max_ms"]),
        ack_min_turn_s=float(ack["min_turn_s"]),
        ack_min_gap_s=float(ack["min_gap_s"]),
        ack_wording={lang: list(words) for lang, words in ack["wording"].items()},
        filler_min_expected_ms=int(raw["filler"]["min_expected_ms"]),
        pacing_min=float(pace["min"]),
        pacing_max=float(pace["max"]),
        pacing_normal=float(pace["normal"]),
        pacing_slow=float(pace["slow"]),
        pacing_fast=float(pace["fast"]),
        repeat_requests_for_slow=int(pace["repeat_requests_for_slow"]),
        fast_wps=float(pace["fast_wps"]),
        min_words_for_rate=int(pace["min_words_for_rate"]),
        min_seconds_for_rate=float(pace["min_seconds_for_rate"]),
        rate_smoothing=float(pace["rate_smoothing"]),
        repeat_phrases=tuple(_nfc(p) for p in pace["repeat_phrases"]),
        backchannel_words=frozenset(_nfc(w) for w in bc["words"]),
        backchannel_max_tokens=int(bc["max_tokens"]),
        noise_markers=frozenset(_nfc(m) for m in bc["noise_markers"]),
        echo_overlap_ratio=float(bc["echo_overlap_ratio"]),
        echo_min_tokens=int(bc["echo_min_tokens"]),
        digit_words=digit_words,
        line_kind_patterns=patterns,
        language_by_script=dict(raw["language_by_script"]),
        protected_line_kinds=frozenset(raw["protected_line_kinds"]),
        no_ack_after_kinds=frozenset(raw["no_ack_after_kinds"]),
        instruction_after_interruption=raw["instructions"]["after_interruption"],
        instruction_pause=raw["instructions"].get("pause", ""),
        instruction_resume=raw["instructions"].get("resume", ""),
        pause_phrases=frozenset(_phrase(p) for p in pause.get("pause_phrases", [])),
        resume_phrases=frozenset(_phrase(p) for p in pause.get("resume_phrases", [])),
        pause_softeners=frozenset(_nfc(w) for w in pause.get("softeners", [])),
        pause_max_tokens=int(pause.get("max_tokens", 5)),
        pause_hold_seconds=float(pause.get("hold_seconds", 45)),
    )


@functools.lru_cache(maxsize=1)
def get_config() -> DynamicsConfig:
    return load_config()
