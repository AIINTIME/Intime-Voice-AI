"""Counter-only log events for conversation dynamics (H17). Never call content.

Every field value must be a number, a bool, or a short label made of letters, digits and _ . : -. Anything else (a sentence, a name, a
phone number with spaces or a transcript) is replaced by "?". So even a coding mistake cannot put the caller's words in a log line.
Event tokens: LIVEKIT_DYNAMICS_TALKOVER, _REPEAT_REQUEST, _RECOVERY, _ACK, _FILLER, _ENDPOINT, _STOP_MS.
"""

from __future__ import annotations

import logging
import re

logger = logging.getLogger("livekit_dynamics")

_SAFE_LABEL = re.compile(r"^[A-Za-z0-9_.:\-]{1,48}$")


def _fmt(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return f"{value:.3f}".rstrip("0").rstrip(".")
    if isinstance(value, str) and _SAFE_LABEL.match(value) and not value.isdigit():
        return value  # a short label with at least one non-digit. Digit-only strings (a phone number, an OTP) become "?"
    return "?"


def log_event(token: str, **fields) -> None:
    try:
        body = " ".join(f"{k}={_fmt(v)}" for k, v in fields.items())
        logger.info("%s %s", token, body)
    except Exception:  # logging must never break a call
        pass
