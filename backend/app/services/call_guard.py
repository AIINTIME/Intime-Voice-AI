"""Active-call capacity guard for the current single-worker deployment. Enforces
`settings.max_active_calls` concurrent calls at a time (currently 3, matching the account's real
Vobiz concurrency limit — see PRD.md 2026-08-26 for how that number was chosen and why it's a
plain backend setting, not user-editable). Multi-*worker* safety (multiple backend processes/
replicas) is still out of scope — `reserve_call_slot`'s advisory lock only protects against races
between concurrent requests within this one process/database, which is what's needed to safely
go from "exactly 1" to "up to N" active calls on a single worker.
"""

import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.models.agent import Agent
from app.models.call import Call
from app.services.integration_events import emit_call_ended
from app.tenant_guard import PLATFORM_WIDE

logger = logging.getLogger("call_guard")

# Arbitrary fixed key for the advisory lock guarding call-slot reservation — any two callers
# passing the same key contend for the same lock, regardless of which table/row they touch.
_CALL_SLOT_LOCK_KEY = 887_744_11

_DAY_KEYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def within_outbound_window(agent: Agent | None, now_utc: datetime | None = None) -> bool:
    """Whether `agent` is allowed to dial right now, per its "Restrict Outbound Window" setting
    (Agent.restrict_outbound_window/outbound_timezone/outbound_hours — Agent Studio → Advanced
    Settings). Defaults to True in every ambiguous case — no agent, restriction disabled, no
    configured hours, or an unrecognised timezone. A misconfiguration should not silently strand
    every call. Shared by every call-placement path (app/routers/outbound.py,
    app/routers/scheduled_calls.py's dial_or_queue, and app/services/scheduler.py's poller) so
    "Restrict Outbound Window" is enforced consistently everywhere a call can be dialed, not just
    the scheduler's queued-call path."""
    if agent is None or not agent.restrict_outbound_window:
        return True

    hours = agent.outbound_hours
    if not isinstance(hours, list) or not hours:
        return True

    now_utc = now_utc or datetime.now(timezone.utc)
    try:
        local = now_utc.astimezone(ZoneInfo(agent.outbound_timezone))
    except (ZoneInfoNotFoundError, ValueError):
        logger.warning("Agent %s has an unusable outbound_timezone %r — not restricting", agent.id, agent.outbound_timezone)
        return True

    today = _DAY_KEYS[local.weekday()]
    entry = next((h for h in hours if isinstance(h, dict) and h.get("day") == today), None)
    if entry is None:
        return True
    if not entry.get("enabled", True):
        return False

    start, end = entry.get("start"), entry.get("end")
    if not start or not end:
        return True

    # "HH:MM" strings compare correctly as text at fixed width. Cross-midnight windows are
    # rejected by the builder UI, so start < end always holds here.
    return start <= local.strftime("%H:%M") <= end


def describe_outbound_window(agent: Agent) -> str:
    """Human-readable reason an agent is currently outside its configured window — used for the
    error message on immediate-dial endpoints (app/routers/outbound.py)."""
    hours = agent.outbound_hours if isinstance(agent.outbound_hours, list) else []
    now_local = datetime.now(ZoneInfo(agent.outbound_timezone)) if agent.outbound_timezone else datetime.now(timezone.utc)
    today = _DAY_KEYS[now_local.weekday()]
    entry = next((h for h in hours if isinstance(h, dict) and h.get("day") == today), None)
    if entry is None or not entry.get("enabled", True):
        return (
            f"This agent can only place outbound calls during its configured hours "
            f"({agent.outbound_timezone}) — it isn't configured to call at all today."
        )
    start, end = entry.get("start"), entry.get("end")
    return (
        f"This agent can only place outbound calls between {start}–{end} ({agent.outbound_timezone}) "
        f"today. It's currently outside that window."
    )


def reap_stale_active_call(db: Session) -> None:
    """A Call stuck at disposition="in_progress" past max_call_age_minutes means something
    crashed (scheduler restart, worker killed mid-call, finalize_call itself failing) without
    ever reaching a terminal disposition. Left alone, that row would permanently occupy one of
    the limited concurrent-call slots — reap it so the slot frees up."""
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=settings.max_call_age_minutes)
    stale = db.query(Call).filter(Call.disposition == "in_progress", Call.started_at < cutoff).all()
    for call in stale:
        call.disposition = "failed"
        call.ended_at = datetime.now(timezone.utc)
        emit_call_ended(db, call)
        logger.warning("[call=%s] STALE_CALL_REAPED age_minutes=%s", call.id, settings.max_call_age_minutes)
    if stale:
        db.commit()


def count_active_calls(db: Session) -> int:
    """Active calls across ALL tenants: the cap is one limit on one carrier account, so a tenant-bound session must
    still count everyone's calls (otherwise every tenant would get the full cap to itself)."""
    return db.query(Call).filter(Call.disposition == "in_progress").execution_options(**PLATFORM_WIDE).count()


def reserve_call_slot(db: Session) -> bool:
    """Returns True if a concurrent-call slot is available, in which case the caller MUST
    `db.add(...)`/`db.commit()` (or `db.rollback()`) the new Call row promptly — this function
    takes a Postgres advisory transaction lock (auto-released on the caller's next commit/
    rollback) around the count check specifically so two near-simultaneous callers can't both
    read the same "count" before either one's new row is visible, and both proceed, overshooting
    `max_active_calls`. Only the check+insert+commit step is serialized this way — the (slower)
    Vobiz REST call that follows a successful reservation runs after the lock is already released,
    so it doesn't block other calls from being placed concurrently.
    """
    db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": _CALL_SLOT_LOCK_KEY})
    active = count_active_calls(db)
    if active >= settings.max_active_calls:
        logger.info("[call_guard] No free slot: %d/%d active", active, settings.max_active_calls)
        # Nothing to keep uncommitted on this path — roll back so the advisory lock releases
        # immediately, instead of staying held until this session's next commit/close.
        db.rollback()
        return False
    logger.info("[call_guard] Reserved slot: %d/%d active before this call", active, settings.max_active_calls)
    return True
