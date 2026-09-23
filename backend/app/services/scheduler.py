"""Background poller that fires scheduled_calls once their scheduled_at time arrives.

No Celery/Redis in this stack yet, and the volume here doesn't need one — a plain asyncio
loop polling Postgres every POLL_INTERVAL_SECONDS is enough for Phase 1.
"""

import asyncio
import logging
import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.scheduled_call import ScheduledCall
from app.services import livekit_dispatch, vobiz
from app.services.call_guard import reap_stale_active_call, reserve_call_slot

logger = logging.getLogger("scheduler")

POLL_INTERVAL_SECONDS = 30
# Vobiz account limit: 1 call-per-second (CPS) — separate from the concurrency cap. If this tick
# dials more than one call, successive place_call() calls are spaced out by this much so we never
# fire faster than Vobiz allows, even while under settings.max_active_calls.
CPS_SPACING_SECONDS = 1.1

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

        now = datetime.now(timezone.utc)
        dialed_this_tick = 0

        while True:
            # reserve_call_slot() takes a Postgres advisory lock around the capacity check —
            # see call_guard.py. Every iteration re-checks capacity, since a slot may have freed
            # (or another entry point may have taken one) since the last iteration.
            if not reserve_call_slot(db):
                # No free slot right now (settings.max_active_calls reached). Any remaining due
                # rows stay `pending` and are retried on the next poll once a slot frees up.
                break

            sc = (
                db.query(ScheduledCall)
                .filter(ScheduledCall.status == "pending", ScheduledCall.scheduled_at <= now)
                .order_by(ScheduledCall.scheduled_at.asc())
                .first()
            )
            if sc is None:
                db.rollback()  # release the reservation's lock — nothing due to dial with it
                break

            if not settings.public_base_url or not settings.vobiz_caller_id:
                sc.status = "failed"
                sc.error = "PUBLIC_BASE_URL or VOBIZ_CALLER_ID not configured"
                db.commit()
                break  # a config issue blocks every call this tick, not just this one

            # Left `pending` rather than failed, so the call goes out on the first poll after
            # the agent's window opens instead of needing to be rescheduled by hand.
            agent = db.get(Agent, sc.agent_id) if sc.agent_id else None
            if not _within_outbound_window(agent, now):
                db.rollback()
                # Stop this tick rather than skipping to a later due row, to keep the existing
                # earliest-due-first ordering guarantee simple — this row is retried every tick
                # until its agent's window opens.
                break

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
            # session opened by Vobiz's near-immediate callback must always be able to see this
            # row. Also releases reserve_call_slot's advisory lock, letting other entry points
            # make their own reservation while this call's (slower) Vobiz REST call is in flight.
            db.commit()
            logger.info("[call=%s] DB_COMMITTED_BEFORE_VOBIZ scheduled_call_id=%s", call.id, sc.id)

            # Engine choice mirrors telephony.py::trigger_outbound_call() exactly — this branch
            # was missing here until a real production bug showed every scheduled call silently
            # went through Vobiz even for agents configured for realtime_engine="livekit".
            # `agent` was already fetched above for the outbound-hours check — reused, not
            # re-queried.
            if agent and agent.realtime_engine == "livekit":
                logger.info("[call=%s] LIVEKIT_REQUEST_SENT scheduled_call_id=%s", call.id, sc.id)
                try:
                    result = livekit_dispatch.place_call_sync(to=sc.phone, call_id=call.id)
                except Exception as e:
                    sc.status = "failed"
                    sc.error = str(e)
                    call.disposition = "failed"
                    call.ended_at = datetime.now(timezone.utc)
                    db.commit()
                    logger.exception("[call=%s] LIVEKIT_REQUEST_FAILED scheduled_call_id=%s", call.id, sc.id)
                    continue
            else:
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
                    # This due call failed, but its slot was never actually used — keep trying to
                    # fill remaining capacity with whatever else is due this tick.
                    continue

            sc.call_id = call.id
            sc.status = "placed"
            call.vobiz_call_uuid = result.get("request_uuid")
            db.commit()
            logger.info(
                "[call=%s] REQUEST_ACCEPTED scheduled_call_id=%s vobiz_call_uuid=%s",
                call.id, sc.id, call.vobiz_call_uuid,
            )
            dialed_this_tick += 1
            if dialed_this_tick >= settings.max_active_calls:
                break  # no point checking for another slot — we already know none are free
            time.sleep(CPS_SPACING_SECONDS)
    finally:
        db.close()


async def run_scheduler_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_place_due_calls)
        except Exception:
            logger.exception("Scheduler loop iteration failed")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
