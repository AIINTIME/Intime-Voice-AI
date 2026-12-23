"""Per-call, per-caller dynamics state (H17). Numbers and labels only. Never a transcript, a name or a phone number.

"Caller" here means the person on this one call. There is no memory across calls (the repo has none).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass
class CallerState:
    endpoint_ms: int
    language: Optional[str] = None  # bank key: "hindi", "english", "bengali", ...
    last_ack_ts: Optional[float] = None
    repeat_count: int = 0
    speech_rate_wps: Optional[float] = None
    cutoff_count: int = 0
    long_wait_count: int = 0
    talkovers: int = 0
    interrupt_lines: int = 0  # how many "please go ahead" lines were played after a barge-in
    recoveries: int = 0
    acks_played: int = 0
    fillers_played: int = 0
    last_agent_kind: str = "none"  # what the agent's last line was: name, number, slot, confirmation, compliance, price, none
