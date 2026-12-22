"""Pause and resume (H17): "wait" / "ruko" stops the agent for a moment, "go ahead" / "bolo" lets it carry on.

Pure text rule, no SDK. A turn counts only when it is the WHOLE turn: a few known words, after softeners such as "okay" or "please" are
dropped at either end. "Wait, what is the hostel fee?" is a real question and is not a pause. The word lists are in
dynamics_config.json ("pause"); Hindi and Bengali wording needs a native speaker to check [TO CONFIRM].

"resume" only has an effect while the call is paused (the controller checks), so "go ahead" said in answer to "shall I proceed?" is
an ordinary turn.
"""

from __future__ import annotations

from typing import Optional

from app.dynamics.bargein import _tokens
from app.dynamics.config import DynamicsConfig

PAUSE = "pause"
RESUME = "resume"


def classify(text: str, cfg: DynamicsConfig) -> Optional[str]:
    """"pause", "resume" or None for one caller turn."""
    tokens = _tokens(text or "")
    while tokens and tokens[0] in cfg.pause_softeners:
        tokens = tokens[1:]
    while tokens and tokens[-1] in cfg.pause_softeners:
        tokens = tokens[:-1]
    if not tokens or len(tokens) > cfg.pause_max_tokens:
        return None
    key = " ".join(tokens)
    if key in cfg.pause_phrases:
        return PAUSE
    if key in cfg.resume_phrases:
        return RESUME
    return None
