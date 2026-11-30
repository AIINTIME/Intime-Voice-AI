"""Feature flags for conversation dynamics (H17). Each behaviour has its own flag, behind one master switch.

Flag names are proposed [TO CONFIRM with Swapnil]. Same pattern as the guard (app/guard/state.py::effective_guard_mode): the master
switch off means every behaviour is off, whatever the individual flag says. All default to off.
"""

from __future__ import annotations

from app.config import settings

BEHAVIOURS = ("bargein", "acks", "fillers", "endpointing", "pacing", "lexicon")


def behaviour_enabled(name: str) -> bool:
    if name not in BEHAVIOURS or not settings.dynamics_enabled:
        return False
    return bool(getattr(settings, f"dynamics_{name}_enabled", False))


def any_enabled() -> bool:
    return any(behaviour_enabled(b) for b in BEHAVIOURS)
