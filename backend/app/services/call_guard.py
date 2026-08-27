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

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.models.call import Call

logger = logging.getLogger("call_guard")

# Arbitrary fixed key for the advisory lock guarding call-slot reservation — any two callers
# passing the same key contend for the same lock, regardless of which table/row they touch.
_CALL_SLOT_LOCK_KEY = 887_744_11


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
        logger.warning("[call=%s] STALE_CALL_REAPED age_minutes=%s", call.id, settings.max_call_age_minutes)
    if stale:
        db.commit()


def count_active_calls(db: Session) -> int:
    return db.query(Call).filter(Call.disposition == "in_progress").count()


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
