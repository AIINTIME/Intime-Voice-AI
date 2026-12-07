"""Acknowledgements (H17 S2 and S3): when a short "haan ji" may play, and when it must not.

An ack plays only after a long caller turn, at most once per gap, in the caller's language, and never while the caller is giving a
number or a name. Detection of digits looks at digit characters in every script AND spoken digit words in English, Hindi and Bengali
(Roman and native script), because a check on digit characters alone misses "nau aath saat".

Trade-off, on the safe side: "mujhe do ya teen BHK chahiye" contains spoken digit words, so it gets no ack.
Wording is a starting value in dynamics_config.json. [TO CONFIRM with the conversation design lead]
"""

from __future__ import annotations

import unicodedata
from typing import Optional

from app.dynamics.config import DynamicsConfig, get_config
from app.dynamics.state import CallerState

_KIND_ORDER = ("compliance", "confirmation", "number", "name", "slot", "price")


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


def contains_digit_or_digit_word(text: str, config: Optional[DynamicsConfig] = None) -> bool:
    """True if the text has a digit in any script (Nd, Nl, No) or a spoken digit word in English, Hindi or Bengali."""
    cfg = config or get_config()
    if not isinstance(text, str) or not text:
        return False
    if any(unicodedata.category(ch).startswith("N") for ch in text):
        return True
    return any(token in cfg.digit_words for token in _tokens(text))


def classify_agent_line(text: str, config: Optional[DynamicsConfig] = None) -> str:
    """What the agent's last line asked for or was: compliance, confirmation, number, name, slot, price, or none."""
    cfg = config or get_config()
    if not isinstance(text, str) or not text.strip():
        return "none"
    norm = unicodedata.normalize("NFC", text)
    for kind in _KIND_ORDER:
        if any(p.search(norm) for p in cfg.line_kind_patterns.get(kind, ())):
            return kind
    return "none"


class AckPolicy:
    def __init__(self, config: Optional[DynamicsConfig] = None):
        self.cfg = config or get_config()

    def ack_text(self, language: Optional[str], counter: int = 0) -> Optional[str]:
        """The ack wording for a language, or None. A language with no wording plays no ack, never a wrong-language one."""
        words = self.cfg.ack_wording.get(language or "")
        if not words:
            return None
        return words[counter % len(words)]

    def should_ack(
        self, state: CallerState, turn_seconds: Optional[float], last_agent_question_type: str, caller_text: str, now: float
    ) -> bool:
        if not state.language or state.language not in self.cfg.ack_wording:
            return False
        if turn_seconds is None or not turn_seconds > self.cfg.ack_min_turn_s:
            return False
        if last_agent_question_type in self.cfg.no_ack_after_kinds:
            return False
        if contains_digit_or_digit_word(caller_text, self.cfg):
            return False
        if state.last_ack_ts is not None and (now - state.last_ack_ts) < self.cfg.ack_min_gap_s:
            return False
        return True
