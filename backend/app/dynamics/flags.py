"""Feature flags for conversation dynamics (H17). Each behaviour has its own flag, behind one master switch.

Flag names are proposed [TO CONFIRM with Swapnil]. Same pattern as the guard (app/guard/state.py::effective_guard_mode): the master
switch off means every behaviour is off, whatever the individual flag says.

"bargein" (smart interruption: an interrupt phrase gets a short "please go ahead" line) also needs the agent's own Adaptive Interruption
switch (Agent Studio, Engine tab) to be on. The env flag is only an emergency off switch (default on). The other behaviours are decided
by the env flags alone, default off.
"""

from __future__ import annotations

from app.config import settings

BEHAVIOURS = ("bargein", "acks", "fillers", "endpointing", "pacing", "lexicon")

# behaviour -> the agents column that switches it on for one agent
PER_AGENT = {"bargein": "adaptive_interruption"}


def behaviour_enabled(name: str, agent_row=None) -> bool:
    if name not in BEHAVIOURS or not settings.dynamics_enabled:
        return False
    if not bool(getattr(settings, f"dynamics_{name}_enabled", False)):
        return False
    column = PER_AGENT.get(name)
    if column is None:
        return True
    return agent_row is not None and bool(getattr(agent_row, column, False))


def any_enabled(agent_row=None) -> bool:
    return any(behaviour_enabled(b, agent_row) for b in BEHAVIOURS)
