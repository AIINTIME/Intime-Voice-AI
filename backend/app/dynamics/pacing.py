"""Pacing (H17): speaking rate 0.9 after two repeat requests, 1.05 for fast callers, always clamped to 0.9 to 1.1.

"Fast caller" is words per second over turns of at least a few words (threshold in config, [TO CONFIRM how STT supplies timing: the
controller uses the caller's speech start and end events). Slowing wins over speeding up. Hesitation or speed is a probability, never
a fact, and decides nothing but a small speed change.
"""

from __future__ import annotations

import math
import unicodedata
from typing import Optional

from app.dynamics.config import DynamicsConfig, get_config
from app.dynamics.state import CallerState


def clamp_rate(x: float, config: Optional[DynamicsConfig] = None) -> float:
    cfg = config or get_config()
    if isinstance(x, float) and math.isnan(x):
        x = cfg.pacing_normal
    return max(cfg.pacing_min, min(cfg.pacing_max, x))


class PacingPolicy:
    def __init__(self, config: Optional[DynamicsConfig] = None):
        self.cfg = config or get_config()

    def rate(self, state: CallerState) -> float:
        cfg = self.cfg
        if state.repeat_count >= cfg.repeat_requests_for_slow:
            return clamp_rate(cfg.pacing_slow, cfg)
        if state.speech_rate_wps is not None and state.speech_rate_wps >= cfg.fast_wps:
            return clamp_rate(cfg.pacing_fast, cfg)
        return clamp_rate(cfg.pacing_normal, cfg)

    def is_repeat_request(self, text: str) -> bool:
        if not isinstance(text, str) or not text:
            return False
        norm = unicodedata.normalize("NFC", text).lower()
        return any(phrase in norm for phrase in self.cfg.repeat_phrases)

    def observe_turn(self, state: CallerState, text: str, words, seconds) -> None:
        """Update repeat count and the caller's speech rate from one finished turn. Bad timing is ignored."""
        if self.is_repeat_request(text):
            state.repeat_count += 1
        try:
            if (
                words is not None
                and seconds is not None
                and words >= self.cfg.min_words_for_rate
                and seconds >= self.cfg.min_seconds_for_rate
            ):
                wps = words / seconds
                if math.isfinite(wps) and wps > 0:
                    a = self.cfg.rate_smoothing
                    state.speech_rate_wps = wps if state.speech_rate_wps is None else a * wps + (1 - a) * state.speech_rate_wps
        except TypeError:
            return
