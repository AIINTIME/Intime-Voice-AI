"""Single-active-call guard for the current single-worker deployment (see PLAN.md /
call-stabilization audit) — deliberately not multi-worker-safe (no SELECT ... FOR UPDATE): that
kind of row locking is out of scope until real multi-call concurrency is being built.
"""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.config import settings
from app.models.call import Call

logger = logging.getLogger("call_guard")


def reap_stale_active_call(db: Session) -> None:
    """A Call stuck at disposition="in_progress" past max_call_age_minutes means something
    crashed (scheduler restart, worker killed mid-call, finalize_call itself failing) without
    ever reaching a terminal disposition. Left alone, that row would block every future call
    forever under the one-active-call guard below — reap it so the slot frees up."""
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=settings.max_call_age_minutes)
    stale = db.query(Call).filter(Call.disposition == "in_progress", Call.started_at < cutoff).all()
    for call in stale:
        call.disposition = "failed"
        call.ended_at = datetime.now(timezone.utc)
        logger.warning("[call=%s] STALE_CALL_REAPED age_minutes=%s", call.id, settings.max_call_age_minutes)
    if stale:
        db.commit()


def has_active_call(db: Session) -> bool:
    return db.query(Call).filter(Call.disposition == "in_progress").first() is not None
