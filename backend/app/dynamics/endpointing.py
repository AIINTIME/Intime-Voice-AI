"""Endpointing adaptation (H17 S1). Per caller, per call. One clamp, 300 to 900 ms.

A CUTOFF (the agent jumped in and the caller was still talking) adds 100 ms. A LONG_WAIT (the caller waited more than 1200 ms for the
agent) subtracts 50 ms. The starting value comes from the tier config (DynamicsConfig.start_endpoint_ms), never from a constant here.

How the two are detected (thresholds in dynamics_config.json, [TO CONFIRM]):
  CUTOFF    the caller's speech resumes within 1.0 s of the agent's audio start, and the agent had played less than 1.5 s.
            A caller who interrupts later or after long agent speech is a normal barge-in, not a cut-off.
  LONG_WAIT the gap from the caller's end of speech to the agent's first audio frame is more than 1200 ms.
"""

from __future__ import annotations

from typing import Optional

from app.dynamics.config import DynamicsConfig, get_config
from app.dynamics.state import CallerState

CUTOFF = "cutoff"
LONG_WAIT = "long_wait"


def detect_cutoff(
    agent_audio_started_at: float, user_resumed_at: float, agent_played_s: float, config: Optional[DynamicsConfig] = None
) -> bool:
    cfg = config or get_config()
    gap_ms = round((user_resumed_at - agent_audio_started_at) * 1000.0, 3)
    return 0 <= gap_ms <= cfg.cutoff_resume_within_ms and round(agent_played_s * 1000.0, 3) < cfg.cutoff_agent_played_max_ms


def detect_long_wait(user_ended_at: float, agent_first_audio_at: float, config: Optional[DynamicsConfig] = None) -> bool:
    cfg = config or get_config()
    return round((agent_first_audio_at - user_ended_at) * 1000.0, 3) > cfg.long_wait_ms


class EndpointAdapter:
    def __init__(self, config: Optional[DynamicsConfig] = None):
        self.cfg = config or get_config()

    def on_event(self, state: CallerState, event: str) -> int:
        """Apply one event to this caller's endpoint. Returns the new value, always inside the bounds."""
        ms = state.endpoint_ms
        if event == CUTOFF:
            ms += self.cfg.cutoff_add_ms
            state.cutoff_count += 1
        elif event == LONG_WAIT:
            ms -= self.cfg.long_wait_sub_ms
            state.long_wait_count += 1
        state.endpoint_ms = self.cfg.clamp_endpoint(ms)
        return state.endpoint_ms
