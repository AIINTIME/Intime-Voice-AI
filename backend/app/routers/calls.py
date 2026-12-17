import csv
import io
import logging
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.models.scheduled_call import ScheduledCall
from app.schemas.call import CallBreachUpdate, CallCreate, CallListResponse, CallOut, DispositionListResponse, ForceEndCallResponse
from app.schemas.campaign_results import LeadUpdate
from app.services import contact_pii, lead_scoring, livekit_dispatch, retention_marker
from app.services.agent_label import agent_label
from app.services.contact_label import contact_label
from app.services.date_filters import ist_day_range_to_utc
from app.services.integration_events import emit_call_ended, emit_disposition_change
from app.services.s3_storage import stream_recording
from app.services.tenancy import Context, get_context, get_scoped, require_any_page, scope, stamp_new

logger = logging.getLogger("calls_router")

# Every route needs a login and only touches this tenant's calls. A User only sees the calls of agents they can see (calls
# follow their agent). Reading calls is allowed from every screen that shows them (the dashboard, support, campaigns,
# evaluations and Agent Studio fill their lists and drawers from these routes); changing a call needs the Call History page.
router = APIRouter(prefix="/api/calls", tags=["calls"], dependencies=[Depends(get_context)])
_READ = [Depends(require_any_page("call_history", "customer_support", "dashboard", "agent_studio", "outbound_campaigns", "campaign_results", "evaluations"))]
_CALL_HISTORY = [Depends(require_any_page("call_history.calls"))]
_CALL_EXPORT = [Depends(require_any_page("call_history.export"))]
_CALL_EDIT = [Depends(require_any_page("call_history.calls", "outbound_campaigns.main", "campaign_results.main"))]
_LEAD_EDIT = [Depends(require_any_page("campaign_results.main", "call_history.calls"))]


def _recording_download_filename(call: Call, contact: Contact | None) -> str:
    """A human-readable name for the Download button's saved file, e.g. "Keshav_Choudhary-
    2026-10-14-a1b2c3d4.mp3" — the contact/caller name plus the call date disambiguates a folder
    of downloads better than the raw S3 object key (a bare UUID) ever could."""
    name = contact_label(contact, contact_pii.plain_name(contact) if contact else None, call.ad_hoc_caller_name, call.ad_hoc_caller_phone)
    safe_name = "".join(c if c.isalnum() else "_" for c in name).strip("_") if name else "call"
    return f"{safe_name}-{call.started_at:%Y-%m-%d}-{str(call.id)[:8]}.mp3"


def _to_call_out(call: Call, contact: Contact | None, agent: Agent | None) -> CallOut:
    # call.recording_url actually holds the S3 object key (private bucket — see the model's own
    # docstring). The value handed to the frontend is this app's own /recording route, not an S3
    # URL of any kind (not even a short-lived presigned one, which is what this used to return) —
    # the browser gets a real line to this backend, authenticated the same way every other
    # request is, and never a direct line to the bucket. See get_call_recording below.
    # A recording or transcript the retention job cleaned holds text (app/services/retention_marker.py): there is nothing to play or show.
    recording_playback_url = f"/api/calls/{call.id}/recording" if retention_marker.has_recording(call.recording_url) else None
    return CallOut(
        id=call.id,
        direction=call.direction,
        started_at=call.started_at,
        ended_at=call.ended_at,
        duration_sec=call.duration_sec,
        disposition=call.disposition,
        breach_tags=call.breach_tags,
        recording_url=recording_playback_url,
        transcript=retention_marker.visible_transcript(call.transcript),
        session_events=retention_marker.visible(call.session_events),
        stt_provider=call.stt_provider,
        llm_provider=call.llm_provider,
        tts_provider=call.tts_provider,
        extracted_data=retention_marker.visible(call.extracted_data),
        evaluation_result=retention_marker.visible(call.evaluation_result),
        lead_temperature=call.lead_temperature,
        lead_reason=call.lead_reason,
        lead_source=call.lead_source,
        lead_converted=call.lead_converted_at is not None,
        campaign_id=call.campaign_id,
        created_at=call.created_at,
        updated_at=call.updated_at,
        contact_id=contact.id if contact else None,
        contact_name=contact_label(contact, contact_pii.plain_name(contact) if contact else None, call.ad_hoc_caller_name, call.ad_hoc_caller_phone),
        contact_phone=contact_pii.plain_phone(contact) if contact else call.ad_hoc_caller_phone,
        client=contact.client if contact else None,
        agent_id=agent.id if agent else None,
        agent_name=agent_label(agent),
        has_recording=retention_marker.has_recording(call.recording_url),
        has_transcript=call.transcript is not None and not retention_marker.is_marker(call.transcript),
        retention_note=retention_marker.note_for(call.transcript, call.recording_url),
        is_live=call.disposition == "in_progress" and call.ended_at is None,
        is_stale=(
            call.disposition == "in_progress"
            and call.ended_at is None
            and call.started_at < datetime.now(timezone.utc) - timedelta(minutes=settings.max_call_age_minutes)
        ),
    )


def _scheduled_call_to_call_out(sc: ScheduledCall, contact: Contact | None, agent: Agent | None) -> CallOut:
    """A still-pending ScheduledCall row, shown in the Calls list as a real row (disposition=
    "scheduled") rather than being invisible until the scheduler poller actually dials it — same
    CallOut shape as a real call, so the frontend needs no new response handling. Only ever called
    for status="pending" rows (see list_calls): once the scheduler dials one, its own status flips
    to "placed"/"failed" and the real Call row it created takes over as the visible row instead —
    merging in anything past "pending" here would show the same call twice."""
    return CallOut(
        id=sc.id,
        direction="outbound",
        started_at=sc.scheduled_at,
        ended_at=None,
        duration_sec=None,
        disposition="scheduled",
        breach_tags=[],
        recording_url=None,
        transcript=None,
        session_events=None,
        stt_provider=None,
        llm_provider=None,
        tts_provider=None,
        extracted_data=None,
        evaluation_result=None,
        created_at=sc.created_at,
        updated_at=sc.updated_at,
        contact_id=contact.id if contact else None,
        contact_name=contact_label(contact, contact_pii.plain_name(contact) if contact else None, sc.caller_name, sc.caller_phone),
        contact_phone=contact_pii.plain_phone(contact) if contact else sc.caller_phone,
        client=contact.client if contact else None,
        agent_id=agent.id if agent else None,
        agent_name=agent_label(agent),
        has_recording=False,
        has_transcript=False,
    )


@router.get("", response_model=CallListResponse, dependencies=_READ)
def list_calls(
    search: str | None = None,
    direction: str | None = None,
    disposition: str | None = Query(default=None, description="Comma-separated list"),
    agent: str | None = Query(default=None, description="Comma-separated agent names"),
    tag: str | None = Query(default=None, description="Comma-separated breach tags"),
    sort: str = Query(default="desc", pattern="^(asc|desc)$"),
    since_days: int | None = Query(default=None, ge=1, description="Only calls started in the last N days"),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    campaign: uuid.UUID | None = Query(default=None, description="Only calls placed by this outbound campaign"),
    limit: int = Query(default=500, ge=1, le=1000),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    """No pagination UI exists on the frontend yet (it loads everything and filters
    client-side, same as the old mock array) — `limit` is a safety cap, not a page size."""
    stmt = scope(select(Call), Call, ctx).outerjoin(Contact, Call.contact_id == Contact.id).outerjoin(Agent, Call.agent_id == Agent.id)

    if start_date and end_date:
        range_start, range_end = ist_day_range_to_utc(start_date, end_date)
        stmt = stmt.where(Call.started_at >= range_start, Call.started_at < range_end)
    elif since_days:
        stmt = stmt.where(Call.started_at >= datetime.now(timezone.utc) - timedelta(days=since_days))
    if direction:
        stmt = stmt.where(Call.direction == direction)
    if campaign:
        stmt = stmt.where(Call.campaign_id == campaign)
    if disposition:
        stmt = stmt.where(Call.disposition.in_(disposition.split(",")))
    if agent:
        stmt = stmt.where(Agent.name.in_(agent.split(",")))
    if tag:
        tags = tag.split(",")
        stmt = stmt.where(or_(*[Call.breach_tags.any(t) for t in tags]))
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(Contact.name.ilike(like), Contact.phone.ilike(like)))

    stmt = stmt.order_by(Call.started_at.desc() if sort == "desc" else Call.started_at.asc()).limit(limit)

    calls_rows = db.scalars(stmt).all()
    calls_out = []
    for call in calls_rows:
        contact = db.get(Contact, call.contact_id) if call.contact_id else None
        agent_obj = db.get(Agent, call.agent_id) if call.agent_id else None
        calls_out.append(_to_call_out(call, contact, agent_obj))

    # Still-pending ScheduledCall rows (Bulk Call from CSV batches over the sync threshold, future
    # Contact-based schedules, or the capacity/outbound-window overflow fallback) have no Call row
    # yet, so without this they're invisible anywhere in the UI until the scheduler poller actually
    # dials them. Shown here as disposition="scheduled" using the same date-range filter applied to
    # scheduled_at that the Call query above applies to started_at — direction/agent/tag/search
    # filtering is already done client-side on the full merged list (see calls/page.tsx), so it
    # isn't replicated here.
    disposition_values = disposition.split(",") if disposition else None
    include_scheduled = campaign is None and (not direction or direction == "outbound") and (
        disposition_values is None or "scheduled" in disposition_values
    )
    if include_scheduled:
        scheduled_stmt = scope(select(ScheduledCall), ScheduledCall, ctx).where(ScheduledCall.status == "pending")
        if start_date and end_date:
            range_start, range_end = ist_day_range_to_utc(start_date, end_date)
            scheduled_stmt = scheduled_stmt.where(
                ScheduledCall.scheduled_at >= range_start, ScheduledCall.scheduled_at < range_end
            )
        elif since_days:
            scheduled_stmt = scheduled_stmt.where(
                ScheduledCall.scheduled_at >= datetime.now(timezone.utc) - timedelta(days=since_days)
            )
        scheduled_stmt = scheduled_stmt.order_by(
            ScheduledCall.scheduled_at.desc() if sort == "desc" else ScheduledCall.scheduled_at.asc()
        ).limit(limit)

        for sc in db.scalars(scheduled_stmt).all():
            contact = db.get(Contact, sc.contact_id) if sc.contact_id else None
            agent_obj = db.get(Agent, sc.agent_id) if sc.agent_id else None
            calls_out.append(_scheduled_call_to_call_out(sc, contact, agent_obj))

        calls_out.sort(key=lambda c: c.started_at, reverse=(sort == "desc"))
        calls_out = calls_out[:limit]

    return CallListResponse(calls=calls_out, total=len(calls_out))


@router.get("/dispositions", response_model=DispositionListResponse, dependencies=_READ)
def list_dispositions(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Real distinct disposition values present across every call this account has ever placed —
    used to populate the Dashboard's Status filter with options that actually exist, the same way
    the Calls page's own Status filter is already derived from real data (there, client-side, from
    its own fetched list — the Dashboard has no raw per-call fetch to derive it from, hence this
    small dedicated endpoint). Registered before /{call_id} so "dispositions" is never swallowed
    by that route's uuid.UUID path param."""
    rows = db.scalars(scope(select(Call.disposition), Call, ctx).distinct()).all()
    return DispositionListResponse(dispositions=sorted({r for r in rows if r}))


@router.get("/export", dependencies=_CALL_EXPORT)
def export_calls_csv(
    connected_only: bool = Query(default=False, description="Completed calls only, vs every call regardless of outcome"),
    since_days: int | None = Query(default=None, ge=1),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    """CSV columns are the standard call fields plus every Post-Call Analysis field that
    actually has a value on at least one exported call — a straight union across whichever
    agents' extraction_schema produced data, not a fixed column list, since different agents
    declare different fields."""
    stmt = scope(select(Call), Call, ctx)
    if connected_only:
        stmt = stmt.where(Call.disposition == "completed")
    if start_date and end_date:
        range_start, range_end = ist_day_range_to_utc(start_date, end_date)
        stmt = stmt.where(Call.started_at >= range_start, Call.started_at < range_end)
    elif since_days:
        stmt = stmt.where(Call.started_at >= datetime.now(timezone.utc) - timedelta(days=since_days))
    stmt = stmt.order_by(Call.started_at.desc())
    calls_rows = db.scalars(stmt).all()

    extraction_columns: list[str] = []
    seen: set[str] = set()
    for call in calls_rows:
        if isinstance(call.extracted_data, dict):
            for key in call.extracted_data:
                if key not in seen:
                    seen.add(key)
                    extraction_columns.append(key)

    base_columns = [
        "Call ID", "Started At", "Ended At", "Duration (sec)", "Direction", "Disposition",
        "Contact Name", "Contact Phone", "Agent",
    ]

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(base_columns + extraction_columns)

    for call in calls_rows:
        contact = db.get(Contact, call.contact_id) if call.contact_id else None
        agent_obj = db.get(Agent, call.agent_id) if call.agent_id else None
        extracted = call.extracted_data if isinstance(call.extracted_data, dict) else {}
        row = [
            str(call.id),
            call.started_at.isoformat() if call.started_at else "",
            call.ended_at.isoformat() if call.ended_at else "",
            call.duration_sec if call.duration_sec is not None else "",
            call.direction,
            call.disposition,
            (contact_label(contact, contact_pii.plain_name(contact) if contact else None, call.ad_hoc_caller_name, call.ad_hoc_caller_phone)) or "",
            (contact_pii.plain_phone(contact) if contact else call.ad_hoc_caller_phone) or "",
            agent_label(agent_obj),
        ] + [extracted.get(col) if extracted.get(col) is not None else "" for col in extraction_columns]
        writer.writerow(row)

    filename = "calls_connected.csv" if connected_only else "calls_all.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("", response_model=CallOut, status_code=201, dependencies=_CALL_HISTORY)
def create_call(payload: CallCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if payload.agent_id and not get_scoped(db, Agent, payload.agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    if payload.contact_id and not get_scoped(db, Contact, payload.contact_id, ctx):
        raise HTTPException(status_code=404, detail="Contact not found")
    call = stamp_new(ctx, Call(**payload.model_dump()))
    db.add(call)
    db.commit()
    db.refresh(call)

    contact = db.get(Contact, call.contact_id) if call.contact_id else None
    agent = db.get(Agent, call.agent_id) if call.agent_id else None
    return _to_call_out(call, contact, agent)


@router.get("/{call_id}", response_model=CallOut, dependencies=_READ)
def get_call(call_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    call = get_scoped(db, Call, call_id, ctx)
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")

    contact = db.get(Contact, call.contact_id) if call.contact_id else None
    agent = db.get(Agent, call.agent_id) if call.agent_id else None
    return _to_call_out(call, contact, agent)


@router.get("/{call_id}/recording", dependencies=_READ)
def get_call_recording(call_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Streams the recording through this backend instead of ever returning an S3 URL of any kind
    — the security decision behind CallOut.recording_url pointing here now (see _to_call_out).
    Guarded by the same auth + tenant scoping as every other call route (get_scoped), not a
    separate check: a request for someone else's call's recording 404s exactly like a request for
    the call itself would.

    The frontend fetches this with the usual Authorization header and plays/downloads it from the
    resulting blob — a bare <a href>/<audio src> can't carry that header, so neither of those talk
    to this route directly."""
    call = get_scoped(db, Call, call_id, ctx)
    if not call or not retention_marker.has_recording(call.recording_url):
        raise HTTPException(status_code=404, detail="Recording not found")

    result = stream_recording(call.recording_url, call.recording_storage, call.tenant_id)
    if not result:
        raise HTTPException(status_code=404, detail="Recording not found")
    body, content_length, content_type = result

    contact = db.get(Contact, call.contact_id) if call.contact_id else None
    filename = _recording_download_filename(call, contact)
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    if content_length is not None:
        headers["Content-Length"] = str(content_length)

    return StreamingResponse(body.iter_chunks(64 * 1024), media_type=content_type, headers=headers)


@router.patch("/{call_id}", response_model=CallOut, dependencies=_CALL_EDIT)
def update_call_breach(call_id: uuid.UUID, payload: CallBreachUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """QA breach-tag editing. `reason` is accepted for the audit-trail UI but not yet
    persisted anywhere — there's no call-level audit log table yet (unlike Contacts'
    ContactAuditLog); add one if/when this needs to be a real compliance record."""
    call = get_scoped(db, Call, call_id, ctx)
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")

    previous_disposition = call.disposition
    if payload.breach_tags is not None:
        call.breach_tags = payload.breach_tags
    if payload.disposition is not None:
        call.disposition = payload.disposition
        # Queue call.disposition_changed (and lead.qualified) for matching Integrations.
        emit_disposition_change(db, call, previous_disposition)

    db.commit()
    db.refresh(call)

    contact = db.get(Contact, call.contact_id) if call.contact_id else None
    agent = db.get(Agent, call.agent_id) if call.agent_id else None
    return _to_call_out(call, contact, agent)


@router.patch("/{call_id}/lead", response_model=CallOut, dependencies=_LEAD_EDIT)
def update_call_lead(call_id: uuid.UUID, payload: LeadUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """A person overrides the lead temperature (the AI never changes it again) and/or marks the lead as converted
    (a real sale or booking, which a call transcript alone cannot prove)."""
    call = get_scoped(db, Call, call_id, ctx)
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    if payload.temperature is None and payload.converted is None:
        raise HTTPException(status_code=422, detail="Nothing to change")
    if payload.temperature is not None:
        if call.disposition in ("in_progress", "no_answer", "failed"):
            raise HTTPException(status_code=409, detail="Only a call that reached a person can be rated as a lead.")
        old_reason = "" if retention_marker.is_marker(call.lead_reason) else (call.lead_reason or "")
        lead_scoring.apply_score(db, call, payload.temperature, (payload.reason or old_reason).strip(), "manual", actor_user_id=ctx.user.id)
    if payload.converted is not None:
        if call.lead_temperature is None:
            raise HTTPException(status_code=409, detail="Rate the lead first, then mark it converted.")
        call.lead_converted_at = datetime.now(timezone.utc) if payload.converted else None
    db.commit()
    db.refresh(call)
    contact = db.get(Contact, call.contact_id) if call.contact_id else None
    agent = db.get(Agent, call.agent_id) if call.agent_id else None
    return _to_call_out(call, contact, agent)


@router.post("/{call_id}/force-end", response_model=ForceEndCallResponse, dependencies=_CALL_HISTORY)
async def force_end_call(call_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Manually ends an in_progress call — real risk: unlike a "scheduled" row (which hasn't
    happened yet), an in_progress row MAY be a genuinely live call with a real person on the
    line right now; the system has no way to tell that apart from a stale/zombie row (one whose
    real call already ended but the DB row never got updated) other than age vs
    settings.max_call_age_minutes — the same threshold app/services/call_guard.py's
    reap_stale_active_call already trusts for its own automatic cleanup (see CallOut.is_stale).

    Actually tears down the LiveKit room via livekit_dispatch.end_call() (previously unused
    anywhere in this codebase) — if the call is genuinely still live, this really hangs up on
    whoever is on the line. If the room is already gone (the call already ended on its own, or
    this is a genuinely stale/zombie row with no real room left), delete_room simply has nothing
    to delete — that's not treated as a failure, since the end goal (free this capacity slot) is
    still correct either way."""
    call = get_scoped(db, Call, call_id, ctx)
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    if call.disposition != "in_progress":
        raise HTTPException(status_code=409, detail=f"Cannot end a call that is already {call.disposition}")

    was_stale = call.started_at < datetime.now(timezone.utc) - timedelta(minutes=settings.max_call_age_minutes)

    try:
        await livekit_dispatch.end_call(f"call-{call.id}")
    except Exception as e:
        logger.warning("[call=%s] FORCE_END_ROOM_DELETE_FAILED error=%s", call.id, e)

    call.disposition = "failed"
    call.ended_at = datetime.now(timezone.utc)
    emit_call_ended(db, call)
    db.commit()

    return ForceEndCallResponse(ended=True, was_stale=was_stale)
