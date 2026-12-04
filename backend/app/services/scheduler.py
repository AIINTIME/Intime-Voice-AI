"""Background poller that fires scheduled_calls once their scheduled_at time arrives.

No Celery/Redis in this stack yet, and the volume here doesn't need one — a plain asyncio
loop polling Postgres every POLL_INTERVAL_SECONDS is enough for Phase 1.
"""

import asyncio
import logging
import time
from datetime import datetime, timezone

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.scheduled_call import ScheduledCall
from app.services import dial_gateway, livekit_dispatch
from app.services.integration_events import emit_call_ended
from app.services.call_guard import reap_stale_active_call, reserve_call_slot, within_outbound_window
from app.services.livekit_inbound import resolve_outbound_caller_number, resolve_outbound_trunk_id
from app.tenant_guard import bind_session, unbind_session

logger = logging.getLogger("scheduler")

POLL_INTERVAL_SECONDS = 30
# Vobiz account limit: 1 call-per-second (CPS) — separate from the concurrency cap. If this tick
# dials more than one call, successive place_call() calls are spaced out by this much so we never
# fire faster than Vobiz allows, even while under settings.max_active_calls.
CPS_SPACING_SECONDS = 1.1


def _place_due_calls() -> None:
    db = SessionLocal()
    try:
        reap_stale_active_call(db)

        now = datetime.now(timezone.utc)
        dialed_this_tick = 0
        # Rows that can't dial right now (their agent is outside its outbound window, or has no
        # outbound number). They stay `pending` for the next tick, but must not block later rows
        # that belong to other agents, so they are skipped for the rest of this tick only.
        skipped: set = set()

        while True:
            # One session works through the due rows of EVERY tenant. Forget the previous row's tenant before looking at the
            # next one (the capacity check below counts the whole platform), then bind to the tenant of the row picked.
            unbind_session(db)
            # reserve_call_slot() takes a Postgres advisory lock around the capacity check —
            # see call_guard.py. Every iteration re-checks capacity, since a slot may have freed
            # (or another entry point may have taken one) since the last iteration.
            if not reserve_call_slot(db):
                # No free slot right now (settings.max_active_calls reached). Any remaining due
                # rows stay `pending` and are retried on the next poll once a slot frees up.
                break

            query = db.query(ScheduledCall).filter(
                ScheduledCall.status == "pending", ScheduledCall.scheduled_at <= now
            )
            if skipped:
                query = query.filter(ScheduledCall.id.notin_(skipped))
            sc = query.order_by(ScheduledCall.scheduled_at.asc()).first()
            if sc is None:
                db.rollback()  # release the reservation's lock — nothing due to dial with it
                break
            # From here on everything this row touches is read from, and created in, ITS tenant (the Call row, its contact,
            # the agent's phone numbers, the integration events); see app/tenant_guard.py.
            bind_session(db, sc.tenant_id)

            # Left `pending` rather than failed, so the call goes out on the first poll after
            # the agent's window opens instead of needing to be rescheduled by hand.
            agent = db.get(Agent, sc.agent_id) if sc.agent_id else None
            if not within_outbound_window(agent, now):
                skipped.add(sc.id)
                db.rollback()
                # Skip just this row (retried every tick until its agent's window opens) and
                # carry on, so one agent's closed hours never hold up another agent's calls.
                continue

            # Enforced going forward (2026-09-29): a named agent must have a real Telephony
            # "Agent Mapping" outbound rule before it can place any call at all — checked before
            # creating a Call row or spending the just-reserved capacity slot. Left `pending`
            # (like the outbound-window check above), not failed: fixing the agent's mapping and
            # letting this same row dial on the next poll is the expected recovery path, no manual
            # resubmission needed.
            from_number = resolve_outbound_caller_number(db, sc.agent_id) if sc.agent_id else None
            if sc.agent_id is not None and from_number is None:
                skipped.add(sc.id)
                logger.warning(
                    "[scheduled_call=%s] LIVEKIT_NO_OUTBOUND_NUMBER agent_id=%s — leaving pending", sc.id, sc.agent_id
                )
                db.rollback()
                continue

            # Create the Call row before placing the call so its id can be embedded in the
            # LiveKit room name (call-{call.id}) — that's how the dispatched worker job later
            # resolves which Agent (prompt/voice/LLM/STT config) is attached to this specific call.
            # Dial gateway (app/services/dial_gateway.py): a number that must not be called is refused here, before a
            # Call row or a call slot is used. The row is marked failed (not left pending), because retrying it every
            # tick would never make the number callable. Committing releases the reservation's lock.
            try:
                ticket = dial_gateway.authorize(db, tenant_id=sc.tenant_id, phone=sc.phone, origin="scheduler")
            except dial_gateway.DialRefused as e:
                sc.status = "failed"
                sc.error = e.message
                db.commit()
                logger.warning("[scheduled_call=%s] DIAL_GATEWAY_REFUSED reason=%s", sc.id, e.reason)
                continue

            call = Call(
                tenant_id=sc.tenant_id,
                contact_id=sc.contact_id,
                agent_id=sc.agent_id,
                placed_by_user_id=sc.scheduled_by_user_id,  # the person who scheduled it (None for older rows and API-key calls)
                direction="outbound",
                started_at=now,
                disposition="in_progress",
                ad_hoc_caller_name=sc.caller_name if sc.contact_id is None else None,
                ad_hoc_caller_phone=sc.caller_phone if sc.contact_id is None else None,
                ad_hoc_context=sc.context if sc.contact_id is None else None,
            )
            db.add(call)
            db.flush()
            # Committed BEFORE dispatching (not batched with anything else): LiveKit's
            # near-immediate job dispatch must always be able to see this row. Also releases
            # reserve_call_slot's advisory lock, letting other entry points make their own
            # reservation while this call's dispatch is in flight.
            db.commit()
            logger.info("[call=%s] DB_COMMITTED_BEFORE_LIVEKIT scheduled_call_id=%s", call.id, sc.id)

            logger.info("[call=%s] LIVEKIT_REQUEST_SENT scheduled_call_id=%s", call.id, sc.id)
            try:
                result = livekit_dispatch.place_call_sync(
                    to=sc.phone,
                    call_id=call.id,
                    ticket=ticket,
                    from_number=from_number,
                    trunk_id=resolve_outbound_trunk_id(db, from_number),
                )
            except Exception as e:
                sc.status = "failed"
                sc.error = str(e)
                call.disposition = "failed"
                call.ended_at = datetime.now(timezone.utc)
                emit_call_ended(db, call)
                db.commit()
                logger.exception("[call=%s] LIVEKIT_REQUEST_FAILED scheduled_call_id=%s", call.id, sc.id)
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
        unbind_session(db)
        db.close()


async def run_scheduler_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_place_due_calls)
        except Exception:
            logger.exception("Scheduler loop iteration failed")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
