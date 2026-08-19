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

router = APIRouter(prefix="/api/scheduled-calls", tags=["scheduled-calls"])


@router.post("", response_model=ScheduleCallsResponse)
def schedule_calls(payload: ScheduleCallsRequest, db: Session = Depends(get_db)):
    if not payload.immediate:
        if payload.scheduled_at is None:
            raise HTTPException(status_code=400, detail="scheduledAt is required when immediate is false")
        if payload.scheduled_at <= datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="scheduledAt must be in the future")

    contacts = {c.id: c for c in db.query(Contact).filter(Contact.id.in_(payload.contact_ids)).all()}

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

            answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call.id}"
            try:
                vobiz.place_call(to=contact.phone, from_=settings.vobiz_caller_id, answer_url=answer_url)
            except vobiz.VobizNotConfigured as e:
                call.disposition = "failed"
                results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)))
                continue
            except Exception as e:
                call.disposition = "failed"
                results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)))
                continue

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
