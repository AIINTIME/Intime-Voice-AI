import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.call import Call
from app.models.contact import Contact
from app.schemas.dashboard import (
    CallVolumePoint,
    CallVolumeResponse,
    CountryVolumeItem,
    CountryVolumeResponse,
    DashboardKpis,
)
from app.services.date_filters import ist_day_range_to_utc
from app.services.phone_country import phone_to_country

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def _pct(numerator: int, denominator: int) -> float:
    return round((numerator / denominator) * 100, 1) if denominator else 0.0


@router.get("/kpis", response_model=DashboardKpis)
def get_kpis(
    since_days: int | None = Query(default=None, ge=1),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    agent_id: uuid.UUID | None = Query(default=None),
    disposition: str | None = Query(default=None, description="Comma-separated list"),
    db: Session = Depends(get_db),
):
    call_stmt = select(Call)
    contact_stmt = select(Contact.id).where(Contact.deleted_at.is_(None))
    if start_date and end_date:
        range_start, range_end = ist_day_range_to_utc(start_date, end_date)
        call_stmt = call_stmt.where(Call.started_at >= range_start, Call.started_at < range_end)
        contact_stmt = contact_stmt.where(Contact.created_at >= range_start, Contact.created_at < range_end)
    elif since_days:
        since = datetime.now(timezone.utc) - timedelta(days=since_days)
        call_stmt = call_stmt.where(Call.started_at >= since)
        contact_stmt = contact_stmt.where(Contact.created_at >= since)
    if agent_id:
        call_stmt = call_stmt.where(Call.agent_id == agent_id)
    if disposition:
        call_stmt = call_stmt.where(Call.disposition.in_(disposition.split(",")))

    calls = db.scalars(call_stmt).all()
    total_contacts_created = len(db.scalars(contact_stmt).all())

    total_calls = len(calls)
    total_billed_duration_min = round(sum(c.duration_sec or 0 for c in calls) / 60, 1)
    connected_calls = sum(1 for c in calls if c.ended_at is not None)
    success_rate = _pct(connected_calls, total_calls)

    outbound = [c for c in calls if c.direction == "outbound"]
    dials = len(outbound)
    connects = sum(1 for c in outbound if c.ended_at is not None)
    connect_rate = _pct(connects, dials)
    voicemails = sum(1 for c in outbound if c.disposition == "Voicemail")

    outreach_contacts = {c.contact_id for c in outbound if c.contact_id}
    reached_contacts = {c.contact_id for c in outbound if c.contact_id and c.ended_at is not None}
    outreaches = len(outreach_contacts)
    reached = len(reached_contacts)
    reach_rate = _pct(reached, outreaches)
    qualified_leads = sum(1 for c in outbound if c.disposition == "Qualified Lead")

    inbound = [c for c in calls if c.direction == "inbound"]
    received = len(inbound)
    answered = sum(1 for c in inbound if c.ended_at is not None)
    answer_rate = _pct(answered, received)
    missed = received - answered

    return DashboardKpis(
        total_calls=total_calls,
        total_billed_duration_min=total_billed_duration_min,
        total_contacts_created=total_contacts_created,
        success_rate=success_rate,
        dials=dials,
        connects=connects,
        connect_rate=connect_rate,
        voicemails=voicemails,
        outreaches=outreaches,
        reached=reached,
        reach_rate=reach_rate,
        qualified_leads=qualified_leads,
        received=received,
        answered=answered,
        answer_rate=answer_rate,
        missed=missed,
    )


@router.get("/call-volume", response_model=CallVolumeResponse)
def get_call_volume(
    hours: int = 24,
    bucket_hours: int = 3,
    agent_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
):
    """Real 3-hour-bucketed inbound/outbound counts over the trailing window — zero-filled
    buckets (not fabricated data) so the chart still renders a sensible axis before any real
    calls exist. Deliberately NOT affected by the dashboard's date-range filter (stays a fixed
    "last 24h" view by design) — only `agent_id` is applied, so the chart still means something
    when a specific agent is selected."""
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    stmt = select(Call).where(Call.started_at >= since)
    if agent_id:
        stmt = stmt.where(Call.agent_id == agent_id)
    calls = db.scalars(stmt).all()

    num_buckets = hours // bucket_hours
    buckets = [{"inbound": 0, "outbound": 0} for _ in range(num_buckets)]

    for call in calls:
        hour_of_day = call.started_at.astimezone(timezone.utc).hour
        idx = hour_of_day // bucket_hours
        if 0 <= idx < num_buckets:
            key = "inbound" if call.direction == "inbound" else "outbound"
            buckets[idx][key] += 1

    data = [
        CallVolumePoint(time=f"{i * bucket_hours:02d}:00", inbound=b["inbound"], outbound=b["outbound"])
        for i, b in enumerate(buckets)
    ]
    return CallVolumeResponse(data=data)


@router.get("/country-volume", response_model=CountryVolumeResponse)
def get_country_volume(
    since_days: int | None = Query(default=None, ge=1),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    agent_id: uuid.UUID | None = Query(default=None),
    disposition: str | None = Query(default=None, description="Comma-separated list"),
    db: Session = Depends(get_db),
):
    """Real aggregation of calls by country, derived from each call's contact phone number
    (see app/services/phone_country.py) — empty/zero until real calls with linked contacts
    exist, never fabricated."""
    stmt = (
        select(Call, Contact.phone)
        .outerjoin(Contact, Call.contact_id == Contact.id)
        .where(Call.contact_id.is_not(None))
    )
    if start_date and end_date:
        range_start, range_end = ist_day_range_to_utc(start_date, end_date)
        stmt = stmt.where(Call.started_at >= range_start, Call.started_at < range_end)
    elif since_days:
        stmt = stmt.where(Call.started_at >= datetime.now(timezone.utc) - timedelta(days=since_days))
    if agent_id:
        stmt = stmt.where(Call.agent_id == agent_id)
    if disposition:
        stmt = stmt.where(Call.disposition.in_(disposition.split(",")))
    rows = db.execute(stmt).all()

    per_country: dict[str, dict[str, int]] = defaultdict(
        lambda: {"calls": 0, "answered": 0, "qualified_lead": 0, "follow_up_needed": 0, "voicemail": 0, "not_interested": 0}
    )

    for call, phone in rows:
        if not phone:
            continue
        country = phone_to_country(phone)
        if not country:
            continue
        bucket = per_country[country]
        bucket["calls"] += 1
        if call.ended_at is not None:
            bucket["answered"] += 1
        if call.disposition == "Qualified Lead":
            bucket["qualified_lead"] += 1
        elif call.disposition == "Follow-up Needed":
            bucket["follow_up_needed"] += 1
        elif call.disposition == "Voicemail":
            bucket["voicemail"] += 1
        elif call.disposition == "Not Interested":
            bucket["not_interested"] += 1

    countries = [
        CountryVolumeItem(
            country=name,
            calls=b["calls"],
            success_rate=_pct(b["answered"], b["calls"]),
            answered=b["answered"],
            dropped=b["calls"] - b["answered"],
            qualified_lead=b["qualified_lead"],
            follow_up_needed=b["follow_up_needed"],
            voicemail=b["voicemail"],
            not_interested=b["not_interested"],
        )
        for name, b in per_country.items()
    ]
    return CountryVolumeResponse(countries=countries)
