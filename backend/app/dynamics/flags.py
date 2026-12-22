"""Feature flags for conversation dynamics (H17). Each behaviour has its own flag, behind one master switch.

Flag names are proposed [TO CONFIRM with Swapnil]. Same pattern as the guard (app/guard/state.py::effective_guard_mode): the master
switch off means every behaviour is off, whatever the individual flag says.

Three behaviours are chosen PER AGENT, with the toggles in the Advanced Settings tab, "Enhancements" section (db_change.md, migration
s7a1c9e5d468): bargein (recover after an interruption), acks (small "hmm" while the caller talks) and pause (pause and resume). For those
the env flags are only emergency off switches (default on) and the agent's own column decides: with no agent row, or a column that is
false, the behaviour is off. The other behaviours (fillers, endpointing, pacing, lexicon) are still decided by the env flags alone,
default off.
"""

from __future__ import annotations

from app.config import settings

BEHAVIOURS = ("bargein", "acks", "fillers", "endpointing", "pacing", "lexicon", "pause")

# behaviour -> the agents column that switches it on for one agent
PER_AGENT = {
    "bargein": "interruption_recovery_enabled",
    "acks": "acks_enabled",
    "pause": "pause_resume_enabled",
}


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
