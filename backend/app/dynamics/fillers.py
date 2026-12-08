"""Fillers (H17 S4): a short spoken line while a tool or retrieval span is really running and is expected to take over 700 ms.

Rules: only for a running span (no span, no filler), only when expected over the minimum, in the caller's language (no bank for
the language means no filler, never a wrong-language one), and never in compliance, price or confirmation lines (no natural
disfluency there). Wording comes from the existing bank in app/livekit/thinking_phrases.py, which has had no native review.
"""

from __future__ import annotations

from typing import Optional, Sequence

from app.dynamics.config import DynamicsConfig, get_config
from app.livekit import thinking_phrases


class FillerPolicy:
    def __init__(self, config: Optional[DynamicsConfig] = None):
        self.cfg = config or get_config()

    def should_fill(
        self,
        span_running: bool,
        expected_ms,
        language: Optional[str],
        line_kind: str = "other",
        counter: int = 0,
        formality: Optional[str] = None,
        verbosity: Optional[str] = None,
        custom: Optional[Sequence[str]] = None,
    ) -> Optional[str]:
        if not span_running:
            return None
        if isinstance(expected_ms, bool) or not isinstance(expected_ms, (int, float)):
            return None
        if not expected_ms > self.cfg.filler_min_expected_ms:
            return None
        if line_kind in self.cfg.protected_line_kinds:
            return None
        if not language or language not in thinking_phrases.BANK:
            return None
        return thinking_phrases.pick_phrase(language, formality, verbosity, custom, counter)
