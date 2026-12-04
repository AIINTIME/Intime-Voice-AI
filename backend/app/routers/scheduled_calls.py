import logging
import time
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.models.scheduled_call import ScheduledCall
from app.schemas.scheduled_call import ScheduleCallsRequest, ScheduleCallsResponse, ScheduledCallResult
from app.services import contact_pii, dial_gateway, livekit_dispatch
from app.tenant_guard import ACTOR_KEY, TENANT_KEY
from app.services.integration_events import emit_call_ended
from app.services.call_guard import reap_stale_active_call, reserve_call_slot, within_outbound_window
from app.services.livekit_inbound import resolve_outbound_caller_number, resolve_outbound_trunk_id
from app.services.tenancy import Context, get_context, get_scoped, require_admin, require_any_page, scope

logger = logging.getLogger("scheduled_calls")

# Vobiz account limit: 1 call-per-second — see scheduler.py's identical constant. Applied here
# too since an immediate batch can dial more than one contact back-to-back in one request.
CPS_SPACING_SECONDS = 1.1

# Call History page (the Schedule Calls dialog). Every route needs a login and only touches this tenant's calls; a User can only
# call with an agent, and to contacts, that they may see. Clearing the WHOLE queue is Admin only.
router = APIRouter(
    prefix="/api/scheduled-calls",
    tags=["scheduled-calls"],
    dependencies=[Depends(get_context), Depends(require_any_page("call_history.bulk_and_scheduled"))],
)


def dial_or_queue(
    db: Session,
    *,
    agent_id: uuid.UUID | None,
    from_number: str | None,
    phone: str,
    contact_id: uuid.UUID | None,
    caller_name: str | None,
    immediate: bool,
    scheduled_at: datetime | None,
    dialed_this_request: int,
    context: dict | None = None,
) -> tuple[ScheduledCallResult, int]:
    """One row's worth of "reserve a slot, rate-limit, create the Call row, dial or queue, build
    the result" — shared by both schedule_calls() (Contact-based) and bulk_calls.py's
    place_bulk_calls() (CSV-row-based, contact_id=None) so the two paths can't drift out of sync.
    `context` ({"email", "custom"}, from a CSV row; see app/services/call_context.py) is carried onto the
    ScheduledCall / Call so {{context.<key>}} placeholders and Tool callContext work for contact-less rows.
    Returns (result, new_dialed_this_request_count)."""
    agent = db.get(Agent, agent_id) if agent_id else None
    # The logged-in person on this request (get_context binds it). None for an API key. Saved on the queued row and on the Call row so
    # the call's stored usage (call_usage.user_id) knows who placed it.
    actor_user_id = db.info.get(ACTOR_KEY)

    if not immediate:
        scheduled_call = ScheduledCall(
            contact_id=contact_id,
            agent_id=agent_id,
            scheduled_by_user_id=actor_user_id,
            phone=phone,
            caller_name=caller_name,
            caller_phone=phone,
            context=context if contact_id is None else None,
            scheduled_at=scheduled_at,
            status="pending",
        )
        db.add(scheduled_call)
        db.flush()
        return (
            ScheduledCallResult(contact_id=contact_id, status="scheduled", scheduled_call_id=scheduled_call.id),
            dialed_this_request,
        )

    # Dial gateway (app/services/dial_gateway.py): checked before anything is queued or dialled, so a number that must not
    # be called is not queued either. The scheduler asks again when a queued row is finally dialled.
    try:
        ticket = dial_gateway.authorize(db, tenant_id=db.info.get(TENANT_KEY), phone=phone, origin="scheduled_calls")
    except dial_gateway.DialRefused as e:
        return ScheduledCallResult(contact_id=contact_id, status="failed", error=e.message), dialed_this_request

    if not within_outbound_window(agent):
        # Outside this agent's configured "Restrict Outbound Window" hours — queue it (same
        # fallback shape as "no free slot" below) rather than failing outright, so a bulk batch
        # submitted outside hours isn't dropped: the scheduler poller already enforces the same
        # window check and will dial this row automatically once it opens.
        queued = ScheduledCall(
            contact_id=contact_id,
            agent_id=agent_id,
            scheduled_by_user_id=actor_user_id,
            phone=phone,
            caller_name=caller_name,
            caller_phone=phone,
            context=context if contact_id is None else None,
            scheduled_at=datetime.now(timezone.utc),
            status="pending",
        )
        db.add(queued)
        db.commit()
        return (
            ScheduledCallResult(
                contact_id=contact_id,
                status="queued",
                scheduled_call_id=queued.id,
                error="Outside this agent's allowed calling hours — queued, will dial automatically once the window opens.",
            ),
            dialed_this_request,
        )

    # Capacity guard (settings.max_active_calls) — re-checked per row, not just once before the
    # loop: placing one immediate call earlier in this same batch may fill the last free slot
    # before the next row is reached.
    if not reserve_call_slot(db):
        # No room right now — queue it instead of failing outright. Scheduling it for "now" means
        # the existing scheduler poller picks it up automatically (within ~POLL_INTERVAL_SECONDS)
        # the moment a slot frees up, instead of this row being silently dropped.
        queued = ScheduledCall(
            contact_id=contact_id,
            agent_id=agent_id,
            scheduled_by_user_id=actor_user_id,
            phone=phone,
            caller_name=caller_name,
            caller_phone=phone,
            context=context if contact_id is None else None,
            scheduled_at=datetime.now(timezone.utc),
            status="pending",
        )
        db.add(queued)
        db.commit()
        return (
            ScheduledCallResult(
                contact_id=contact_id,
                status="queued",
                scheduled_call_id=queued.id,
                error="Another outbound call is currently active — queued, will dial once a slot frees up.",
            ),
            dialed_this_request,
        )

    if dialed_this_request > 0:
        time.sleep(CPS_SPACING_SECONDS)  # rate limit on the underlying SIP trunk — see module constant above

    # Create the Call row before placing the call so its id can be embedded in the LiveKit room
    # name (call-{call.id}) — that's how the dispatched worker job later resolves which Agent is
    # attached to this specific call.
    call = Call(
        contact_id=contact_id,
        agent_id=agent_id,
        placed_by_user_id=actor_user_id,
        direction="outbound",
        started_at=datetime.now(timezone.utc),
        disposition="in_progress",
        ad_hoc_caller_name=caller_name if contact_id is None else None,
        ad_hoc_caller_phone=phone if contact_id is None else None,
        ad_hoc_context=context if contact_id is None else None,
    )
    db.add(call)
    db.flush()
    # Committed BEFORE dispatching: LiveKit's near-immediate job dispatch must always be able to
    # see this row.
    db.commit()
    logger.info("[call=%s] DB_COMMITTED_BEFORE_LIVEKIT", call.id)

    logger.info("[call=%s] LIVEKIT_REQUEST_SENT", call.id)
    try:
        result = livekit_dispatch.place_call_sync(
            to=phone,
            call_id=call.id,
            ticket=ticket,
            from_number=from_number,
            trunk_id=resolve_outbound_trunk_id(db, from_number),
        )
    except livekit_dispatch.LiveKitNotConfigured as e:
        call.disposition = "failed"
        call.ended_at = datetime.now(timezone.utc)
        emit_call_ended(db, call)
        db.commit()
        logger.warning("[call=%s] LIVEKIT_REQUEST_FAILED: %s", call.id, e)
        return ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)), dialed_this_request
    except Exception as e:
        call.disposition = "failed"
        call.ended_at = datetime.now(timezone.utc)
        emit_call_ended(db, call)
        db.commit()
        logger.exception("[call=%s] LIVEKIT_REQUEST_FAILED", call.id)
        return ScheduledCallResult(contact_id=contact_id, status="failed", error=str(e)), dialed_this_request

    call.vobiz_call_uuid = result.get("request_uuid")
    db.commit()
    logger.info("[call=%s] REQUEST_ACCEPTED vobiz_call_uuid=%s", call.id, call.vobiz_call_uuid)

    return ScheduledCallResult(contact_id=contact_id, status="placed", call_id=call.id), dialed_this_request + 1


@router.post("", response_model=ScheduleCallsResponse)
def schedule_calls(payload: ScheduleCallsRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if payload.agent_id is not None and not get_scoped(db, Agent, payload.agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    if not payload.immediate:
        if payload.scheduled_at is None:
            raise HTTPException(status_code=400, detail="scheduledAt is required when immediate is false")
        if payload.scheduled_at <= datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="scheduledAt must be in the future")

    # Enforced going forward (2026-09-29): a named agent must have a real Telephony "Agent
    # Mapping" outbound rule before it can place any call at all — checked once for the whole
    # batch (payload.agent_id is one value shared by every contact in this request), before any
    # Contact/Call/ScheduledCall row is touched. Agent-less requests (no agent_id) are unaffected.
    if payload.agent_id is not None and resolve_outbound_caller_number(db, payload.agent_id) is None:
        raise HTTPException(
            status_code=400,
            detail="This agent has no outbound phone number assigned. Add one under "
            "Telephony → Agent Mapping before placing outbound calls.",
        )

    contacts = {c.id: c for c in db.scalars(scope(select(Contact), Contact, ctx).where(Contact.id.in_(payload.contact_ids))).all()}

    reap_stale_active_call(db)

    from_number = resolve_outbound_caller_number(db, payload.agent_id) if payload.agent_id else None

    results: list[ScheduledCallResult] = []
    dialed_this_request = 0
    for contact_id in payload.contact_ids:
        contact = contacts.get(contact_id)
        if not contact:
            results.append(ScheduledCallResult(contact_id=contact_id, status="failed", error="Contact not found"))
            continue

        result, dialed_this_request = dial_or_queue(
            db,
            agent_id=payload.agent_id,
            from_number=from_number,
            phone=contact_pii.plain_phone(contact),
            contact_id=contact.id,
            caller_name=contact_pii.plain_name(contact),
            immediate=payload.immediate,
            scheduled_at=payload.scheduled_at,
            dialed_this_request=dialed_this_request,
        )
        results.append(result)

    db.commit()
    return ScheduleCallsResponse(results=results)


@router.delete("/{scheduled_call_id}", status_code=204)
def cancel_scheduled_call(scheduled_call_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Rejects one still-queued call — the scheduler (scheduler.py's _place_due_calls) only ever
    queries status == "pending", so setting any other value is immediately sufficient to keep this
    row out of the dial queue forever; no change needed in the scheduler loop itself. "cancelled"
    was already documented as a valid status value on this column (see scheduled_call.py's own
    comment) but nothing ever set it until now."""
    sc = get_scoped(db, ScheduledCall, scheduled_call_id, ctx)
    if not sc:
        raise HTTPException(status_code=404, detail="Scheduled call not found")
    if sc.status != "pending":
        raise HTTPException(status_code=409, detail=f"Cannot cancel a call that is already {sc.status}")
    sc.status = "cancelled"
    db.commit()


@router.delete("", status_code=200, dependencies=[Depends(require_admin)])
def cancel_all_scheduled_calls(db: Session = Depends(get_db)):
    """Clears the entire queue of still-pending calls in one request — real use case: a test call
    triggered manually otherwise has to wait behind every older queued row, since the scheduler
    dials strictly in scheduled_at order, one at a time per poll tick (scheduler.py's own FIFO
    behavior, not a capacity-limit issue — see that module's docstring)."""
    updated = (
        db.query(ScheduledCall)
        .filter(ScheduledCall.status == "pending")
        .update({"status": "cancelled"}, synchronize_session=False)
    )
    db.commit()
    return {"cancelled": updated}
