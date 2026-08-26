"""Background poller that fires scheduled_calls once their scheduled_at time arrives.

No Celery/Redis in this stack yet, and the volume here doesn't need one — a plain asyncio
loop polling Postgres every POLL_INTERVAL_SECONDS is enough for Phase 1.
"""

import asyncio
import logging
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.scheduled_call import ScheduledCall
from app.services import vobiz
from app.services.call_guard import has_active_call, reap_stale_active_call

logger = logging.getLogger("scheduler")

POLL_INTERVAL_SECONDS = 30

_DAY_KEYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def _within_outbound_window(agent: Agent | None, now_utc: datetime) -> bool:
    """Whether `agent` is allowed to dial right now.

    Defaults to True in every ambiguous case — no agent, restriction disabled, no configured
    hours, or an unrecognised timezone. A misconfiguration should not silently strand every
    scheduled call in `pending` forever.
    """
    if agent is None or not agent.restrict_outbound_window:
        return True

    hours = agent.outbound_hours
    if not isinstance(hours, list) or not hours:
        return True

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


def _place_due_calls() -> None:
    db = SessionLocal()
    try:
        reap_stale_active_call(db)

        if has_active_call(db):
            # Single-active-call guard (stabilization phase, single-worker deployment only —
            # not safe against multiple scheduler replicas). Left `pending`, not failed: it will
            # be retried on the next poll once the active call finishes.
            return

        now = datetime.now(timezone.utc)
        # Only the single earliest due call is dialed per tick — one active call at a time means
        # there is never a reason to dial more than one here even if several are due.
        sc = (
            db.query(ScheduledCall)
            .filter(ScheduledCall.status == "pending", ScheduledCall.scheduled_at <= now)
            .order_by(ScheduledCall.scheduled_at.asc())
            .first()
        )
        if sc is None:
            return

        if not settings.public_base_url or not settings.vobiz_caller_id:
            sc.status = "failed"
            sc.error = "PUBLIC_BASE_URL or VOBIZ_CALLER_ID not configured"
            db.commit()
            return

        # Left `pending` rather than failed, so the call goes out on the first poll after
        # the agent's window opens instead of needing to be rescheduled by hand.
        agent = db.get(Agent, sc.agent_id) if sc.agent_id else None
        if not _within_outbound_window(agent, now):
            return

        # Create the Call row before placing the call so its id can be embedded in
        # answer_url — that's how the WebSocket stream handler later resolves which Agent
        # (prompt/voice/LLM/STT config) is attached to this specific call.
        call = Call(
            contact_id=sc.contact_id,
            agent_id=sc.agent_id,
            direction="outbound",
            started_at=now,
            disposition="in_progress",
        )
        db.add(call)
        db.flush()
        # Committed BEFORE calling Vobiz (not batched with anything else): a WebSocket/webhook
        # session opened by Vobiz's near-immediate callback must always be able to see this row.
        db.commit()
        logger.info("[call=%s] DB_COMMITTED_BEFORE_VOBIZ scheduled_call_id=%s", call.id, sc.id)

        answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call.id}"
        logger.info("[call=%s] VOBIZ_REQUEST_SENT scheduled_call_id=%s", call.id, sc.id)
        try:
            result = vobiz.place_call(to=sc.phone, from_=settings.vobiz_caller_id, answer_url=answer_url)
        except Exception as e:
            sc.status = "failed"
            sc.error = str(e)
            call.disposition = "failed"
            call.ended_at = datetime.now(timezone.utc)
            db.commit()
            logger.exception("[call=%s] VOBIZ_REQUEST_FAILED scheduled_call_id=%s", call.id, sc.id)
            return

        sc.call_id = call.id
        sc.status = "placed"
        call.vobiz_call_uuid = result.get("request_uuid")
        db.commit()
        logger.info(
            "[call=%s] VOBIZ_REQUEST_ACCEPTED scheduled_call_id=%s vobiz_call_uuid=%s",
            call.id, sc.id, call.vobiz_call_uuid,
        )
    finally:
        db.close()


async def run_scheduler_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_place_due_calls)
        except Exception:
            logger.exception("Scheduler loop iteration failed")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
