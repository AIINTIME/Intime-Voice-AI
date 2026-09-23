import logging
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.models.scheduled_call import ScheduledCall
from app.schemas.scheduled_call import ScheduleCallsRequest, ScheduleCallsResponse, ScheduledCallResult
from app.services import livekit_dispatch, vobiz
from app.services.call_guard import reap_stale_active_call, reserve_call_slot

logger = logging.getLogger("scheduled_calls")

# Vobiz account limit: 1 call-per-second — see scheduler.py's identical constant. Applied here
# too since an immediate batch can dial more than one contact back-to-back in one request.
CPS_SPACING_SECONDS = 1.1

router = APIRouter(prefix="/api/scheduled-calls", tags=["scheduled-calls"])


@router.post("", response_model=ScheduleCallsResponse)
def schedule_calls(payload: ScheduleCallsRequest, db: Session = Depends(get_db)):
    if not payload.immediate:
        if payload.scheduled_at is None:
            raise HTTPException(status_code=400, detail="scheduledAt is required when immediate is false")
        if payload.scheduled_at <= datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="scheduledAt must be in the future")

    contacts = {c.id: c for c in db.query(Contact).filter(Contact.id.in_(payload.contact_ids)).all()}

    reap_stale_active_call(db)

    results: list[ScheduledCallResult] = []
    dialed_this_request = 0
    for contact_id in payload.contact_ids:
        contact = contacts.get(contact_id)
        if not contact:
            results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error="Contact not found"))
            continue

        if payload.immediate:
            if not settings.public_base_url or not settings.vobiz_caller_id:
                results.append(
                    ScheduledCallResult(contact_id=contact_id, status="failed", error="Telephony not configured")
                )
                continue

            # Capacity guard (settings.max_active_calls) — re-checked per contact, not just once
            # before the loop: placing one immediate call earlier in this same batch may fill the
            # last free slot before the next contact is reached.
            if not reserve_call_slot(db):
                # No room right now — queue it instead of failing outright. Scheduling it for
                # "now" means the existing scheduler poller picks it up automatically (within
                # ~POLL_INTERVAL_SECONDS) the moment a slot frees up, instead of this contact
                # being silently dropped and needing a manual retry.
                queued = ScheduledCall(
                    contact_id=contact.id,
                    agent_id=payload.agent_id,
                    phone=contact.phone,
                    scheduled_at=datetime.now(timezone.utc),
                    status="pending",
                )
                db.add(queued)
                db.commit()
                results.append(
                    ScheduledCallResult(
                        contact_id=contact_id,
                        status="queued",
                        scheduled_call_id=queued.id,
                        error="Another outbound call is currently active — queued, will dial once a slot frees up.",
                    )
                )
                continue

            if dialed_this_request > 0:
                time.sleep(CPS_SPACING_SECONDS)  # Vobiz CPS=1 limit — see module constant above

            # Create the Call row before placing the call so its id can be embedded in
            # answer_url — that's how the WebSocket stream handler later resolves which Agent
            # is attached to this specific call.
            call = Call(
                contact_id=contact.id,
                agent_id=payload.agent_id,
                direction="outbound",
                started_at=datetime.now(timezone.utc),
                disposition="in_progress",
            )
            db.add(call)
            db.flush()
            # Committed BEFORE calling Vobiz: a WebSocket/webhook session opened by Vobiz's
            # near-immediate callback must always be able to see this row (previously this
            # commit only happened once, after the whole contact_ids batch had been dialed).
            db.commit()
            logger.info("[call=%s] DB_COMMITTED_BEFORE_VOBIZ", call.id)

            # Engine choice mirrors telephony.py::trigger_outbound_call() exactly — this branch
            # was missing here until a real production bug showed every call placed through this
            # endpoint (the app's actual "Schedule Calls" UI) silently went through Vobiz even for
            # agents configured for realtime_engine="livekit".
            agent = db.get(Agent, payload.agent_id) if payload.agent_id else None
            if agent and agent.realtime_engine == "livekit":
                logger.info("[call=%s] LIVEKIT_REQUEST_SENT", call.id)
                try:
                    result = livekit_dispatch.place_call_sync(to=contact.phone, call_id=call.id)
                except livekit_dispatch.LiveKitNotConfigured as e:
                    call.disposition = "failed"
                    call.ended_at = datetime.now(timezone.utc)
                    db.commit()
                    logger.warning("[call=%s] LIVEKIT_REQUEST_FAILED: %s", call.id, e)
                    results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)))
                    continue
                except Exception as e:
                    call.disposition = "failed"
                    call.ended_at = datetime.now(timezone.utc)
                    db.commit()
                    logger.exception("[call=%s] LIVEKIT_REQUEST_FAILED", call.id)
                    results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)))
                    continue
            else:
                answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call.id}"
                logger.info("[call=%s] VOBIZ_REQUEST_SENT", call.id)
                try:
                    result = vobiz.place_call(to=contact.phone, from_=settings.vobiz_caller_id, answer_url=answer_url)
                except vobiz.VobizNotConfigured as e:
                    call.disposition = "failed"
                    call.ended_at = datetime.now(timezone.utc)
                    db.commit()
                    logger.warning("[call=%s] VOBIZ_REQUEST_FAILED: %s", call.id, e)
                    results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)))
                    continue
                except Exception as e:
                    call.disposition = "failed"
                    call.ended_at = datetime.now(timezone.utc)
                    db.commit()
                    logger.exception("[call=%s] VOBIZ_REQUEST_FAILED", call.id)
                    results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)))
                    continue

            call.vobiz_call_uuid = result.get("request_uuid")
            db.commit()
            logger.info("[call=%s] REQUEST_ACCEPTED vobiz_call_uuid=%s", call.id, call.vobiz_call_uuid)

            results.append(ScheduledCallResult(contact_id=contact_id, status="placed", call_id=call.id))
            dialed_this_request += 1
        else:
            scheduled_call = ScheduledCall(
                contact_id=contact.id,
                agent_id=payload.agent_id,
                phone=contact.phone,
                scheduled_at=payload.scheduled_at,
                status="pending",
            )
            db.add(scheduled_call)
            db.flush()
            results.append(
                ScheduledCallResult(contact_id=contact_id, status="scheduled", scheduled_call_id=scheduled_call.id)
            )

    db.commit()
    return ScheduleCallsResponse(results=results)
