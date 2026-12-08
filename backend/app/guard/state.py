"""One GuardState lives for one call (like EscalationState). It holds what the guards need to remember:

  allowed_tools            names of the tools this agent really has on this call (set when each tool is built)
  pending_confirmation     "tool_name:args_hash" of the action the caller was asked to confirm, or None
  caller_confirmed_last_turn  True only when the caller's latest turn was a clean yes to that pending action
  evidence                 the numbers the agent may state (see app.guard.evidence)
  events                   guard_blocked / guard_would_block entries for the call's audit trail (no call content)

Tool results never touch allowed_tools or the confirmation fields. Only our own code does.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Iterable

from app.config import settings
from app.guard import intent
from app.guard.evidence import Evidence

MODES = ("off", "shadow", "on")

logger = logging.getLogger(__name__)


def effective_guard_mode(mode: str | None) -> str:
    """The mode really used. Order: the master switch (guard_enabled=false forces off), then guard_mode_override (forces one mode for
    every agent), then the agent's own setting. An unknown agent value means off. An invalid override is ignored and logged."""
    if not settings.guard_enabled:
        return "off"
    forced = (settings.guard_mode_override or "").strip().lower()
    if forced in MODES:
        return forced
    if forced:
        logger.warning("GUARD_MODE_OVERRIDE is not one of off, shadow, on; ignored")
    return mode if mode in MODES else "off"


def _csv(value: str) -> list[str]:
    return [p.strip() for p in (value or "").split(",") if p.strip()]


class GuardState:
    def __init__(
        self,
        *,
        tenant_id: Any,
        session_id: Any,
        mode: str = "on",
        store=None,
        trusted_keys: Iterable[str] | None = None,
        harmless_units: Iterable[str] | None = None,
    ) -> None:
        self.tenant_id = tenant_id
        self.session_id = session_id
        self.mode = mode if mode in MODES else "off"
        self._store = store
        self.evidence = Evidence(_csv(settings.guard_evidence_tool_keys) if trusted_keys is None else trusted_keys)
        self.harmless_units = frozenset(_csv(settings.guard_harmless_units) if harmless_units is None else harmless_units)

        self.allowed_tools: set[str] = set()
        self.tool_write: dict[str, bool] = {}
        self.tool_schemas: dict[str, dict | None] = {}

        self.pending_confirmation: str | None = None
        self.pending_asked = False  # the confirmation question was really spoken to the caller
        self.caller_confirmed_last_turn = False
        self.events: list[dict] = []

    @property
    def enforcing(self) -> bool:
        return self.mode == "on"

    @property
    def store(self):
        if self._store is None:
            from app.guard.store import get_store

            self._store = get_store()
        return self._store

    def register_tool(self, name: str, *, write: bool, schema: dict | None) -> None:
        """Called by our own tool builders. Nothing a tool returns can call this."""
        self.allowed_tools.add(name)
        self.tool_write[name] = bool(write)
        self.tool_schemas[name] = schema

    def mark_question_asked(self) -> None:
        if self.pending_confirmation is not None:
            self.pending_asked = True

    def clear_confirmation(self) -> None:
        self.pending_confirmation = None
        self.pending_asked = False
        self.caller_confirmed_last_turn = False

    def on_user_turn(self, text: str) -> None:
        """A new caller turn. A clean yes to the pending, already-asked action confirms it for THIS turn only. Anything
        that is not a yes drops the pending action: the agent has moved on, so a later yes may answer something else."""
        self.evidence.begin_turn()
        confirmed = bool(self.pending_confirmation and self.pending_asked and intent.is_yes(text))
        self.caller_confirmed_last_turn = confirmed
        if not confirmed:
            self.pending_confirmation = None
            self.pending_asked = False

    def record(self, kind: str, guard: str, reason: str, **data: Any) -> dict:
        """One audit entry. Names and counts only: never the caller's words, a tool's arguments or the draft reply."""
        event = {"kind": kind, "guard": guard, "reason": reason, **data, "t": time.monotonic()}
        self.events.append(event)
        return event

    def record_event(self, event: dict) -> None:
        """Adds an event made elsewhere (the output guard) to this call's trail."""
        self.events.append({**event, "t": time.monotonic()})
