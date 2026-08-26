import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.call import Call
from app.models.contact import Contact
from app.models.scheduled_call import ScheduledCall
from app.schemas.scheduled_call import ScheduleCallsRequest, ScheduleCallsResponse, ScheduledCallResult
from app.services import vobiz
from app.services.call_guard import has_active_call, reap_stale_active_call

logger = logging.getLogger("scheduled_calls")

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

            # Single-active-call guard (stabilization phase, single-worker deployment only).
            # Re-checked per contact, not just once before the loop: placing one immediate call
            # earlier in this same batch makes the next one active too.
            if has_active_call(db):
                results.append(
                    ScheduledCallResult(
                        contact_id=contact_id, status="failed", error="Another outbound call is currently active."
                    )
                )
                continue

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
            logger.info("[call=%s] VOBIZ_REQUEST_ACCEPTED vobiz_call_uuid=%s", call.id, call.vobiz_call_uuid)

            results.append(ScheduledCallResult(contact_id=contact_id, status="placed", call_id=call.id))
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
