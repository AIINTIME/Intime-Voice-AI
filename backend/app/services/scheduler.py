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
        now = datetime.now(timezone.utc)
        due = db.query(ScheduledCall).filter(ScheduledCall.status == "pending", ScheduledCall.scheduled_at <= now).all()

        for sc in due:
            if not settings.public_base_url or not settings.vobiz_caller_id:
                sc.status = "failed"
                sc.error = "PUBLIC_BASE_URL or VOBIZ_CALLER_ID not configured"
                continue

            # Left `pending` rather than failed, so the call goes out on the first poll after
            # the agent's window opens instead of needing to be rescheduled by hand.
            agent = db.get(Agent, sc.agent_id) if sc.agent_id else None
            if not _within_outbound_window(agent, now):
                continue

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

            answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call.id}"
            try:
                result = vobiz.place_call(to=sc.phone, from_=settings.vobiz_caller_id, answer_url=answer_url)
            except Exception as e:
                sc.status = "failed"
                sc.error = str(e)
                call.disposition = "failed"
                logger.exception("Failed to place scheduled call %s", sc.id)
                continue

            sc.call_id = call.id
            sc.status = "placed"
            logger.info("Placed scheduled call %s -> Vobiz request_uuid=%s", sc.id, result.get("request_uuid"))

        db.commit()
    finally:
        db.close()


async def run_scheduler_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_place_due_calls)
        except Exception:
            logger.exception("Scheduler loop iteration failed")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
