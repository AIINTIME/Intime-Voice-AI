"""Interrupt phrases (H17): "wait", "wait wait", "please listen", "ruko", "sorry" said by a caller who cut the agent off.

Pure text rule, no SDK. A turn counts only when it is the WHOLE turn: a few known words, after softeners such as "okay" or "please" are
dropped at either end and repeated words ("wait wait wait") are folded into one. "Wait, what is the hostel fee?" is a real question and is
not an interrupt phrase. The word lists are in dynamics_config.json ("interrupt"); Hindi and Bengali wording needs a native speaker to
check [TO CONFIRM].

The controller uses this only when the caller really cut the agent off. The same word said as an answer ("no") is then an ordinary turn.
"""

from __future__ import annotations

from app.dynamics.bargein import _tokens
from app.dynamics.config import DynamicsConfig


def _fold_repeats(tokens: list) -> list:
    """wait wait wait -> wait. Only neighbours that are equal are folded."""
    out: list = []
    for token in tokens:
        if not out or out[-1] != token:
            out.append(token)
    return out


def is_interrupt_phrase(text: str, cfg: DynamicsConfig) -> bool:
    """True when the whole turn is an interrupt phrase."""
    tokens = _tokens(text or "")
    while tokens and tokens[0] in cfg.interrupt_softeners:
        tokens = tokens[1:]
    while tokens and tokens[-1] in cfg.interrupt_softeners:
        tokens = tokens[:-1]
    tokens = _fold_repeats(tokens)
    if not tokens or len(tokens) > cfg.interrupt_max_tokens:
        return False
    return " ".join(tokens) in cfg.interrupt_phrases
