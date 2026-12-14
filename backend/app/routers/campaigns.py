"""Outbound campaigns: create, launch/pause/resume/stop, progress, contact list, CSV export.
The dialing itself is app/services/campaign_runner.py."""

import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.campaign import Campaign, CampaignContact
from app.models.contact import Contact
from app.schemas.campaign import (
    AudiencePreview,
    AudiencePreviewRequest,
    CampaignContactList,
    CampaignContactOut,
    CampaignCounters,
    CampaignCreate,
    CampaignList,
    CampaignOptions,
    CampaignOut,
    CampaignUpdate,
    CsvPreview,
    LaunchRequest,
)
from app.schemas.campaign_results import CampaignResultsList, LeadRubricUpdate, ScoreLeadsResult
from app.services import campaign_csv, campaign_runner as runner, lead_scoring, number_status
from app.services.agent_label import agent_label
from app.services.livekit_inbound import resolve_outbound_caller_number
from app.services.campaign_results import MIN_ANSWERED_FOR_RANKING, build_results
from app.services.phone_validation import COUNTRY_RULES
from app.services.tenancy import Context, get_context, get_scoped, require_any_page, scope, stamp_new

# Every route needs a login and only touches this tenant's campaigns (a User: only those assigned to or created by them, and
# only the contacts they may see when a campaign is built). The Outbound Campaigns page runs them; the Campaign Results page
# also reads them and owns the results, lead-scoring and rubric routes.
router = APIRouter(prefix="/api/campaigns", tags=["campaigns"], dependencies=[Depends(get_context)])
_RUN = [Depends(require_any_page("outbound_campaigns.main"))]
_READ = [Depends(require_any_page("outbound_campaigns.main", "campaign_results.main"))]
_RESULTS = [Depends(require_any_page("campaign_results.main"))]

_ACTION_NAMES = {"pause": "paused", "resume": "running"}


def _get(db: Session, campaign_id: uuid.UUID, ctx: Context) -> Campaign:
    c = get_scoped(db, Campaign, campaign_id, ctx)
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found")
    return c


def _out(db: Session, c: Campaign) -> CampaignOut:
    agent = db.get(Agent, c.agent_id) if c.agent_id else None
    base = CampaignOut.model_validate(
        {
            **{k: getattr(c, k) for k in CampaignOut.model_fields if hasattr(c, k)},
            "agent_name": agent_label(agent),
            "window_open_now": c.status == "running" and runner.window_open(c, datetime.now(timezone.utc)),
            "counters": CampaignCounters(**runner.counters(db, c.id)),
        }
    )
    return base


def _check_outbound_number_ready(db: Session, c: Campaign) -> None:
    """Refuses to start or resume a campaign whose agent would call from a number its carrier says cannot make calls yet
    (identity or KYC pending, blocked, inactive): every call would be refused and the whole list would be burned. Reads
    the carrier's own answer; if that is unknown or the carrier cannot be reached, the campaign is allowed."""
    number = resolve_outbound_caller_number(db, c.agent_id)
    if not number:
        return
    status = number_status.blocking_status_sync(number)
    if status is not None:
        raise HTTPException(
            status_code=409,
            detail=f"The agent's outbound number {number} can't make calls yet. {status.message or ''}".strip()
            + " Map another number to this agent, or fix the number first.",
        )


def _check_settings(**kw) -> None:
    try:
        runner.validate_settings(**kw)
    except runner.CampaignError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.get("", response_model=CampaignList, dependencies=_READ)
def list_campaigns(status: str | None = None, client: str | None = None, q: str | None = Query(default=None, max_length=200), db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    stmt = scope(select(Campaign), Campaign, ctx).order_by(Campaign.created_at.desc()).limit(500)
    if status:
        stmt = stmt.where(Campaign.status == status)
    if client:
        stmt = stmt.where(Campaign.client == client)
    if q and q.strip():
        stmt = stmt.where(Campaign.name.ilike(f"%{q.strip()}%"))
    return CampaignList(campaigns=[_out(db, c) for c in db.scalars(stmt).all()])


@router.get("/options", response_model=CampaignOptions, dependencies=_RUN)
def campaign_options(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Real client names and tags found on Contacts, plus the server's hard limits, for the wizard."""
    clients = [c for (c,) in db.execute(scope(select(Contact.client), Contact, ctx).where(Contact.deleted_at.is_(None), Contact.client.is_not(None)).distinct().order_by(Contact.client)).all() if c]
    tags = sorted({tag for (tag,) in db.execute(scope(select(func.unnest(Contact.tags)), Contact, ctx).where(Contact.deleted_at.is_(None)).distinct()).all() if tag})
    return CampaignOptions(
        clients=clients,
        tags=tags,
        max_concurrency=settings.max_active_calls,
        earliest_hour=settings.campaign_earliest_hour,
        latest_hour=settings.campaign_latest_hour,
    )


@router.post("/csv-preview", response_model=CsvPreview, dependencies=_RUN)
def csv_preview(file: UploadFile = File(...), country: str = Form(...), db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Checks an uploaded CSV (phone numbers valid for `country`, duplicates, people already marked Do-Not-Disturb,
    tags found) and returns the cleaned rows. Saves NOTHING - the rows only become part of a campaign when it is created."""
    if country.upper() not in {r.iso for r in COUNTRY_RULES}:
        raise HTTPException(status_code=422, detail="Pick the country these phone numbers belong to.")
    raw = file.file.read(campaign_csv.MAX_CSV_BYTES + 1)
    try:
        return campaign_csv.preview_csv_bytes(db, raw, country.upper())
    except campaign_csv.CsvTooLarge as e:
        raise HTTPException(status_code=413, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.post("/preview-audience", response_model=AudiencePreview, dependencies=_RUN)
def preview_audience(payload: AudiencePreviewRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """What a campaign with this audience would dial - shown live in the wizard."""
    return runner.preview_audience(
        db, client=(payload.client or None), tags=[t for t in payload.audience_tags if t.strip()], skip_dnd=payload.skip_dnd, require_consent=payload.require_consent, visible_to=ctx
    )


@router.post("", response_model=CampaignOut, status_code=201, dependencies=_RUN)
def create_campaign(payload: CampaignCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, payload.agent_id, ctx)
    if agent is None or agent.deleted_at is not None:
        raise HTTPException(status_code=422, detail="Pick an existing agent")
    _check_settings(
        window_days=payload.window_days, window_start=payload.window_start, window_end=payload.window_end, tz=payload.timezone,
        max_concurrency=payload.max_concurrency, max_attempts=payload.max_attempts, retry_delay_minutes=payload.retry_delay_minutes,
        follow_up_delay_hours=payload.follow_up_delay_hours, max_follow_ups=payload.max_follow_ups,
    )
    is_csv = payload.audience_source == "csv"
    if is_csv:
        if payload.require_consent:
            raise HTTPException(status_code=422, detail="'Only contacts with consent' applies to saved contacts. CSV people have no consent record, so turn it off for a CSV campaign.")
        if not payload.csv_rows:
            raise HTTPException(status_code=422, detail="Upload a CSV with at least one valid person first.")
        if (payload.csv_country or "").upper() not in {r.iso for r in COUNTRY_RULES}:
            raise HTTPException(status_code=422, detail="Pick the country these phone numbers belong to.")
    c = stamp_new(ctx, Campaign(
        name=payload.name.strip(),
        agent_id=payload.agent_id,
        status="draft",
        audience_source=payload.audience_source,
        client=None if is_csv else ((payload.client or "").strip() or None),
        audience_tags=[t.strip() for t in payload.audience_tags if t.strip()],
        skip_dnd=payload.skip_dnd,
        require_consent=payload.require_consent,
        window_days=list(dict.fromkeys(payload.window_days)),
        window_start=payload.window_start,
        window_end=payload.window_end,
        timezone=payload.timezone,
        max_concurrency=payload.max_concurrency,
        max_attempts=payload.max_attempts,
        retry_delay_minutes=payload.retry_delay_minutes,
        auto_follow_up=payload.auto_follow_up,
        follow_up_delay_hours=payload.follow_up_delay_hours,
        max_follow_ups=payload.max_follow_ups,
        created_by=(payload.created_by or ctx.user.name).strip() or ctx.user.name,
    ))
    if not c.name:
        raise HTTPException(status_code=422, detail="Give the campaign a name")
    db.add(c)
    db.flush()
    if is_csv:
        usable = runner.import_csv_rows(db, c, [r.model_dump() for r in payload.csv_rows], payload.csv_country.upper())
        if usable == 0:
            db.rollback()
            raise HTTPException(status_code=422, detail="None of the people in that CSV can be called (invalid numbers, Do-Not-Disturb, or not matching the selected tags).")
    db.commit()
    db.refresh(c)
    return _out(db, c)


@router.get("/results", response_model=CampaignResultsList, dependencies=_RESULTS)
def campaign_results_list(ids: str | None = Query(default=None, description="Comma-separated campaign ids; omit for every campaign that has placed calls"), db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Funnel + hot/warm/cold numbers per campaign, for the Campaign Results page (also used to compare campaigns)."""
    if ids:
        try:
            wanted = [uuid.UUID(x) for x in ids.split(",") if x.strip()][:20]
        except ValueError:
            raise HTTPException(status_code=422, detail="ids must be campaign ids separated by commas")
        stmt = scope(select(Campaign), Campaign, ctx).where(Campaign.id.in_(wanted))
    else:
        has_calls = select(Call.campaign_id).where(Call.campaign_id.is_not(None)).distinct()
        stmt = scope(select(Campaign), Campaign, ctx).where(Campaign.id.in_(has_calls)).order_by(Campaign.created_at.desc()).limit(50)
    return CampaignResultsList(items=[build_results(db, c) for c in db.scalars(stmt).all()], min_answered_for_ranking=MIN_ANSWERED_FOR_RANKING)


@router.patch("/{campaign_id}/lead-rubric", response_model=CampaignOut, dependencies=_RESULTS)
def update_lead_rubric(campaign_id: uuid.UUID, payload: LeadRubricUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """What counts as a hot / warm / cold lead in this campaign. Allowed in any status: it only affects calls scored from now on."""
    c = _get(db, campaign_id, ctx)
    c.lead_rubric = (payload.lead_rubric or "").strip() or None
    db.commit()
    db.refresh(c)
    return _out(db, c)


@router.post("/{campaign_id}/score-leads", response_model=ScoreLeadsResult, dependencies=_RESULTS)
def score_unscored_leads(campaign_id: uuid.UUID, dry_run: bool = Query(default=False), limit: int = Query(default=50, ge=1, le=100), db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Scores answered calls of this campaign that have no lead temperature yet (calls made before scoring existed, or
    where the AI step failed). dry_run only counts them. Each call is one small LLM request; at most `limit` per request."""
    c = _get(db, campaign_id, ctx)
    agent = db.get(Agent, c.agent_id) if c.agent_id else None  # same tenant (the session is bound to it); the campaign itself was checked above
    base = (
        select(Call)
        .where(Call.campaign_id == c.id, Call.disposition == "completed", Call.lead_temperature.is_(None), Call.transcript.is_not(None))
        .order_by(Call.started_at.desc())
    )
    candidates = [call for call in db.scalars(base).all() if lead_scoring.has_conversation(call.transcript)]
    if dry_run:
        return ScoreLeadsResult(eligible=len(candidates), scored=0, failed=0, remaining=len(candidates))
    scored = failed = 0
    for call in candidates[:limit]:
        if lead_scoring.score_call(db, call, agent, c.lead_rubric):
            scored += 1
            db.commit()
        else:
            failed += 1
            db.rollback()
    return ScoreLeadsResult(eligible=len(candidates), scored=scored, failed=failed, remaining=max(0, len(candidates) - scored))


@router.get("/{campaign_id}", response_model=CampaignOut, dependencies=_READ)
def get_campaign(campaign_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _out(db, _get(db, campaign_id, ctx))


@router.patch("/{campaign_id}", response_model=CampaignOut, dependencies=_RUN)
def update_campaign(campaign_id: uuid.UUID, payload: CampaignUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    c = _get(db, campaign_id, ctx)
    if c.status not in ("draft", "paused"):
        raise HTTPException(status_code=409, detail="A campaign can only be edited while it is a draft or paused.")
    data = payload.model_dump(exclude_none=True)
    merged = {
        "window_days": data.get("window_days", c.window_days),
        "window_start": data.get("window_start", c.window_start),
        "window_end": data.get("window_end", c.window_end),
        "tz": data.get("timezone", c.timezone),
        "max_concurrency": data.get("max_concurrency", c.max_concurrency),
        "max_attempts": data.get("max_attempts", c.max_attempts),
        "retry_delay_minutes": data.get("retry_delay_minutes", c.retry_delay_minutes),
        "follow_up_delay_hours": data.get("follow_up_delay_hours", c.follow_up_delay_hours),
        "max_follow_ups": data.get("max_follow_ups", c.max_follow_ups),
    }
    _check_settings(**merged)
    if "name" in data:
        if not data["name"].strip():
            raise HTTPException(status_code=422, detail="Give the campaign a name")
        c.name = data["name"].strip()
    c.window_days, c.window_start, c.window_end, c.timezone = list(dict.fromkeys(merged["window_days"])), merged["window_start"], merged["window_end"], merged["tz"]
    c.max_concurrency, c.max_attempts, c.retry_delay_minutes = merged["max_concurrency"], merged["max_attempts"], merged["retry_delay_minutes"]
    c.follow_up_delay_hours, c.max_follow_ups = merged["follow_up_delay_hours"], merged["max_follow_ups"]
    if "auto_follow_up" in data:
        c.auto_follow_up = data["auto_follow_up"]
    db.commit()
    db.refresh(c)
    return _out(db, c)


@router.post("/{campaign_id}/start", response_model=CampaignOut, dependencies=_RUN)
def start_campaign(campaign_id: uuid.UUID, payload: LaunchRequest | None = None, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Builds the contact list and starts now, or schedules for a future `startAt`."""
    c = _get(db, campaign_id, ctx)
    _check_outbound_number_ready(db, c)
    try:
        runner.launch(db, c, start_at=payload.start_at if payload else None, visible_to=ctx)
    except runner.CampaignError as e:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(e))
    db.commit()
    db.refresh(c)
    return _out(db, c)


def _transition(db: Session, campaign_id: uuid.UUID, action: str, ctx: Context) -> CampaignOut:
    c = _get(db, campaign_id, ctx)
    if not runner.can_transition(c.status, action):
        raise HTTPException(status_code=409, detail=f"Can't {action} a campaign that is {c.status}.")
    if action == "resume":
        _check_outbound_number_ready(db, c)
    if action == "stop":
        runner.stop(db, c)
    else:
        c.status = _ACTION_NAMES[action]
    db.commit()
    db.refresh(c)
    return _out(db, c)


@router.post("/{campaign_id}/pause", response_model=CampaignOut, dependencies=_RUN)
def pause_campaign(campaign_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _transition(db, campaign_id, "pause", ctx)


@router.post("/{campaign_id}/resume", response_model=CampaignOut, dependencies=_RUN)
def resume_campaign(campaign_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _transition(db, campaign_id, "resume", ctx)


@router.post("/{campaign_id}/stop", response_model=CampaignOut, dependencies=_RUN)
def stop_campaign(campaign_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _transition(db, campaign_id, "stop", ctx)


@router.delete("/{campaign_id}", status_code=204, dependencies=_RUN)
def delete_campaign(campaign_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Removes a campaign and its contact list. Only a campaign that is NOT dialing can be deleted (draft, completed
    or stopped) - a running, paused or scheduled one must be stopped first, so nothing is ever deleted while calls
    could still go out. Call History is kept: the calls stay, they just no longer point to the deleted campaign.
    Saved Contacts are never touched."""
    c = _get(db, campaign_id, ctx)
    if c.status not in ("draft", "completed", "stopped"):
        raise HTTPException(status_code=409, detail=f"This campaign is {c.status}. Stop it first, then delete it.")
    in_flight = db.scalar(select(func.count()).select_from(CampaignContact).where(CampaignContact.campaign_id == c.id, CampaignContact.status == "dialing")) or 0
    if in_flight:
        raise HTTPException(status_code=409, detail=f"{in_flight} call(s) from this campaign are still in progress. Wait for them to finish, then delete it.")
    db.delete(c)  # campaign_contacts cascade; calls.campaign_id / campaign_contact_id are set to NULL
    db.commit()


@router.get("/{campaign_id}/contacts", response_model=CampaignContactList, dependencies=_READ)
def campaign_contacts(
    campaign_id: uuid.UUID,
    status: str | None = None,
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    _get(db, campaign_id, ctx)
    stmt = select(CampaignContact).where(CampaignContact.campaign_id == campaign_id)
    if status:
        stmt = stmt.where(CampaignContact.status == status)
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(CampaignContact.name.ilike(like) | CampaignContact.phone.ilike(like))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(CampaignContact.status, CampaignContact.name, CampaignContact.id).limit(limit).offset(offset)).all()
    return CampaignContactList(contacts=[CampaignContactOut.model_validate(r) for r in rows], total=total)


def _csv_cell(value) -> str:
    """Spreadsheet-safe: a cell starting with = + - @ would be run as a formula when the file is opened."""
    s = "" if value is None else str(value)
    return "'" + s if s[:1] in ("=", "+", "-", "@") else s


@router.get("/{campaign_id}/export", dependencies=_RUN)
def export_campaign(campaign_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    c = _get(db, campaign_id, ctx)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["name", "phone", "email", "tags", "status", "attempts", "last_disposition", "skip_reason", "last_attempt_at"])
    for r in db.scalars(select(CampaignContact).where(CampaignContact.campaign_id == campaign_id).order_by(CampaignContact.name, CampaignContact.id)).all():
        w.writerow([_csv_cell(r.name), _csv_cell(r.phone), _csv_cell(r.email), _csv_cell("; ".join(r.tags or [])), r.status, r.attempts, _csv_cell(r.last_disposition), _csv_cell(r.skip_reason), r.last_attempt_at.isoformat() if r.last_attempt_at else ""])
    safe = "".join(ch if ch.isalnum() else "_" for ch in c.name).strip("_") or "campaign"
    return StreamingResponse(
        iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{safe}-contacts.csv"'}
    )
