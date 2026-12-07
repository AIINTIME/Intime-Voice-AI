"""Audit trail and log lines for the guards. Names and numbers only, never the caller's words, a tool's arguments or the
draft reply. Same shapes as app/livekit/escalation.py so the Calls tab timeline can show them."""

from __future__ import annotations

from typing import Any, Callable


def log_line(agent_id: Any, mode: str, event: dict) -> str:
    extra = " ".join(f"{k}={v}" for k, v in event.items() if k not in ("kind", "guard", "reason", "t"))
    return (
        f"[agent={agent_id}] LIVEKIT_GUARD mode={mode} kind={event.get('kind')} guard={event.get('guard')} "
        f"reason={str(event.get('reason', '')).replace(' ', '_')}" + (f" {extra}" if extra else "")
    )


def summary_fragment(state) -> str:
    counts: dict[str, int] = {}
    for item in state.events:
        key = f"{item['guard']}_{item['kind']}"
        counts[key] = counts.get(key, 0) + 1
    return "guard_events=%d %s" % (len(state.events), " ".join(f"{k}={v}" for k, v in sorted(counts.items())))


def audit_events(state, call_t0: float, new_event_id: Callable[[], str]) -> list[dict]:
    """The call's guard events as events_log entries. `type` is guard_blocked or guard_would_block."""
    out: list[dict] = []
    for item in state.events:
        out.append(
            {
                "id": new_event_id(),
                "type": item["kind"],
                "lane": "events",
                "start": max(0.0, item.get("t", call_t0) - call_t0),
                "data": {k: v for k, v in item.items() if k not in ("kind", "t")},
            }
        )
    return out
