import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.schemas.dashboard import (
    AgentLeaderboardItem,
    AgentLeaderboardResponse,
    AlertItem,
    CallVolumePoint,
    CallVolumeResponse,
    CountryVolumeItem,
    CountryVolumeResponse,
    DailyTrendPoint,
    DailyTrendResponse,
    DashboardKpis,
    FailedCallRateAlertResponse,
    NotificationItem,
    NotificationsResponse,
)
from app.services.date_filters import IST, ist_day_range_to_utc
from app.services.phone_country import phone_to_country

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def _pct(numerator: int, denominator: int) -> float:
    return round((numerator / denominator) * 100, 1) if denominator else 0.0


def _agent_ids_for_language(db: Session, language: str) -> list[uuid.UUID]:
    """Agent.primary_language is real, per-agent config set in the Agent Studio wizard — this is
    the first runtime code to actually read it (previously write-only, confirmed unused anywhere
    else in the backend). Filters calls down to agents whose primary_language matches; this is
    agent configuration, not a record of what language a given call was actually conducted in
    (no such field exists on Call) — see the Dashboard KPI audit this filter is based on."""
    return list(db.scalars(select(Agent.id).where(Agent.primary_language == language)))


@router.get("/kpis", response_model=DashboardKpis)
def get_kpis(
    since_days: int | None = Query(default=None, ge=1),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    agent_id: uuid.UUID | None = Query(default=None),
    disposition: str | None = Query(default=None, description="Comma-separated list"),
    language: str | None = Query(default=None, description="Filter to agents configured for this primary_language"),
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
    if language:
        call_stmt = call_stmt.where(Call.agent_id.in_(_agent_ids_for_language(db, language)))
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


@router.get("/daily-trend", response_model=DailyTrendResponse)
def get_daily_trend(
    days: int | None = Query(default=None, ge=1, le=90),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    agent_id: uuid.UUID | None = Query(default=None),
    language: str | None = Query(default=None, description="Filter to agents configured for this primary_language"),
    db: Session = Depends(get_db),
):
    """Real per-day breakdown (IST calendar days) for the Executive Dashboard's "Calls & Outcomes"
    chart — total/connected/qualified counts per day, zero-filled for days with no calls (not
    fabricated), same convention as get_call_volume above. Definitions mirror get_kpis exactly:
    connected = Call.ended_at is not None (any direction); qualified_leads = outbound calls with
    disposition == "Qualified Lead".

    Accepts either `days` (a trailing window ending today, the original/default shape) or an
    explicit `start_date`/`end_date` pair (so the shared DateRangeFilter's "All Time"/custom-range
    presets — which don't fit a single trailing-days count — still work). Either way, the actual
    bucketed window is capped at 90 days so a very wide range still renders a readable chart
    instead of thousands of daily points, the same ceiling `days` itself already had."""
    today = datetime.now(IST).date()
    if start_date and end_date:
        start_day, end_day = start_date, end_date
        if (end_day - start_day).days + 1 > 90:
            start_day = end_day - timedelta(days=89)
    else:
        window = days or 7
        end_day = today
        start_day = today - timedelta(days=window - 1)
    num_days = (end_day - start_day).days + 1
    range_start, range_end = ist_day_range_to_utc(start_day, end_day)

    stmt = select(Call).where(Call.started_at >= range_start, Call.started_at < range_end)
    if agent_id:
        stmt = stmt.where(Call.agent_id == agent_id)
    if language:
        stmt = stmt.where(Call.agent_id.in_(_agent_ids_for_language(db, language)))
    calls = db.scalars(stmt).all()

    buckets: dict[date, dict[str, int]] = {
        start_day + timedelta(days=i): {"total": 0, "connected": 0, "qualified": 0} for i in range(num_days)
    }
    for call in calls:
        day = call.started_at.astimezone(IST).date()
        bucket = buckets.get(day)
        if bucket is None:
            continue
        bucket["total"] += 1
        if call.ended_at is not None:
            bucket["connected"] += 1
        if call.direction == "outbound" and call.disposition == "Qualified Lead":
            bucket["qualified"] += 1

    data = [
        DailyTrendPoint(
            date=day.isoformat(),
            total_calls=b["total"],
            connected_calls=b["connected"],
            qualified_leads=b["qualified"],
        )
        for day, b in sorted(buckets.items())
    ]
    return DailyTrendResponse(data=data)


@router.get("/notifications", response_model=NotificationsResponse)
def get_notifications(
    since: datetime = Query(..., description="ISO timestamp — only calls started after this are returned"),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Simple polling-based notification feed (2026-10-30) — no new infra (no websocket/SSE/queue):
    the client polls this every ~30s with the `server_time` this endpoint last returned as `since`,
    matching the pattern this project already uses elsewhere for "what's new" (e.g. the Calls
    page's own refetch-on-interval). Two real, meaningful call-level events, matching this
    project's actual dispositions (call_finalizer.py/call_guard.py): a new Qualified Lead, or a
    new failed call — not a fabricated "KPI crossed a threshold" heuristic, which would need a
    configurable threshold this project has no UI for yet."""
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    stmt = (
        select(Call)
        .where(Call.started_at > since, Call.disposition.in_(["Qualified Lead", "failed"]))
        .order_by(Call.started_at.desc())
        .limit(limit)
    )
    calls = db.scalars(stmt).all()

    items = []
    for call in calls:
        if call.disposition == "Qualified Lead":
            items.append(
                NotificationItem(
                    id=str(call.id),
                    type="qualified_lead",
                    title="New Qualified Lead",
                    detail=f"A {call.direction} call was marked as a Qualified Lead.",
                    time=call.started_at.isoformat(),
                    severity="Low",
                )
            )
        else:
            items.append(
                NotificationItem(
                    id=str(call.id),
                    type="failed_call",
                    title="Call Failed",
                    detail=f"A {call.direction} call ended with a failed disposition.",
                    time=call.started_at.isoformat(),
                    severity="Medium",
                )
            )

    return NotificationsResponse(data=items, server_time=datetime.now(timezone.utc).isoformat())


@router.get("/agent-leaderboard", response_model=AgentLeaderboardResponse)
def get_agent_leaderboard(
    since_days: int | None = Query(default=None, ge=1),
    start_date: date | None = Query(default=None, description="Custom range start (IST calendar day), paired with end_date"),
    end_date: date | None = Query(default=None, description="Custom range end (IST calendar day), inclusive"),
    language: str | None = Query(default=None, description="Filter to agents configured for this primary_language"),
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    """Real per-agent Connect Rate / Qualified Leads ranking for the Executive Dashboard's "Top
    Agent Performance" card — a genuine SQL GROUP BY aggregation (unlike get_kpis, which loads
    full rows into Python; calling that once per agent would mean one full table scan per agent,
    which doesn't scale as agent count grows). Outbound-only, matching get_kpis' own
    connect_rate/qualified_leads definitions exactly. No "appointments" metric — confirmed in the
    Dashboard KPI audit that no appointment concept exists anywhere in this schema."""
    conditions = [Call.agent_id.is_not(None), Call.direction == "outbound"]
    if start_date and end_date:
        range_start, range_end = ist_day_range_to_utc(start_date, end_date)
        conditions += [Call.started_at >= range_start, Call.started_at < range_end]
    elif since_days:
        conditions.append(Call.started_at >= datetime.now(timezone.utc) - timedelta(days=since_days))
    if language:
        conditions.append(Call.agent_id.in_(_agent_ids_for_language(db, language)))

    rows = db.execute(
        select(
            Call.agent_id,
            func.count().label("dials"),
            func.sum(case((Call.ended_at.is_not(None), 1), else_=0)).label("connects"),
            func.sum(case((Call.disposition == "Qualified Lead", 1), else_=0)).label("qualified"),
        )
        .where(*conditions)
        .group_by(Call.agent_id)
    ).all()

    agent_ids = [r.agent_id for r in rows]
    agents = {a.id: a for a in db.scalars(select(Agent).where(Agent.id.in_(agent_ids)))} if agent_ids else {}

    items = []
    for r in rows:
        agent = agents.get(r.agent_id)
        if not agent or agent.deleted_at is not None:
            continue
        items.append(
            AgentLeaderboardItem(
                agent_id=str(r.agent_id),
                agent_name=agent.name,
                dials=r.dials,
                connects=int(r.connects or 0),
                connect_rate=_pct(int(r.connects or 0), r.dials),
                qualified_leads=int(r.qualified or 0),
            )
        )
    items.sort(key=lambda i: i.qualified_leads, reverse=True)
    return AgentLeaderboardResponse(data=items[:limit])


@router.get("/failed-call-rate-alert", response_model=FailedCallRateAlertResponse)
def get_failed_call_rate_alert(
    window_minutes: int = Query(default=30, ge=1, le=1440),
    min_calls: int = Query(default=5, ge=1, description="Minimum real call volume before a rate is meaningful"),
    threshold_pct: float = Query(default=10.0, ge=0),
    db: Session = Depends(get_db),
):
    """Real, trivial aggregation on data that already exists — same `disposition == "failed"`
    value get_notifications already queries, just aggregated into a rate instead of itemized
    events. Returns alert=None (not a fabricated always-on alert, and not a noisy alert off a
    handful of calls) unless there's enough real volume AND the rate genuinely exceeds the
    threshold."""
    since = datetime.now(timezone.utc) - timedelta(minutes=window_minutes)
    calls = db.scalars(select(Call).where(Call.started_at >= since)).all()
    total = len(calls)
    failed = sum(1 for c in calls if c.disposition == "failed")
    rate = _pct(failed, total)

    if total < min_calls or rate < threshold_pct:
        return FailedCallRateAlertResponse(alert=None)

    return FailedCallRateAlertResponse(
        alert=AlertItem(
            id="failed-call-rate",
            title="High Failed Call Rate",
            detail=f"{rate:.1f}% failed calls in the last {window_minutes} minutes.",
            severity="High" if rate >= 25 else "Medium",
        )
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
