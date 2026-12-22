"""Barge-in Sensitivity (Agent Studio, Advanced Settings): turns the 0 to 100 slider into the two numbers LiveKit reads.

LiveKit has no sensitivity setting. It stops the agent when the caller has spoken for `min_duration` seconds AND the transcript has
`min_words` words. The slider moves both, around the values the agent already has:
    50  : nothing changes (Min Duration and Min Words exactly as saved)
    100 : half the duration, about two words fewer  (the agent stops sooner)
    0   : one and a half times the duration, about two words more (the agent is harder to stop)
The formula is our own design, not a vendor rule [TO CONFIRM on real calls]. min_words 0 stays 0 (no word gate).
Pure function, no SDK, so it is testable without a call.
"""

from __future__ import annotations

MIN_DURATION_FLOOR_S = 0.2
MIN_DURATION_CEILING_S = 5.0
MIN_WORDS_FLOOR = 1
MIN_WORDS_CEILING = 10
DEFAULT_SENSITIVITY = 50


def _sensitivity(agent_row) -> int:
    raw = getattr(agent_row, "barge_in_sensitivity", None)
    try:
        value = int(raw) if raw is not None else DEFAULT_SENSITIVITY
    except (TypeError, ValueError):
        value = DEFAULT_SENSITIVITY
    return max(0, min(100, value))


def effective_interruption(agent_row) -> tuple[float, int]:
    """(min_duration_s, min_words) to give LiveKit for this agent."""
    base_duration = float(getattr(agent_row, "interruption_min_duration_sec", 1.0) or 0.0)
    base_words = int(getattr(agent_row, "interruption_min_words", 3) or 0)
    s = _sensitivity(agent_row)
    if s == DEFAULT_SENSITIVITY:
        return base_duration, base_words
    factor = 1.5 - s / 100.0
    duration = base_duration * factor
    if base_duration > 0:
        duration = max(MIN_DURATION_FLOOR_S, min(MIN_DURATION_CEILING_S, duration))
    words = base_words
    if base_words > 0:
        words = max(MIN_WORDS_FLOOR, min(MIN_WORDS_CEILING, base_words - round((s - 50) / 25)))
    return round(duration, 2), words
