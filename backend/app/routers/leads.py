"""Leads: the CRM view of everyone the campaign agents have spoken to (see app/services/leads.py).

  GET   /api/leads                      list with filters (temperature, stage, owner, campaign, due, search)
  GET   /api/leads/summary              the counts for the tiles
  GET   /api/leads/export               the same list as a CSV file
  GET   /api/leads/{id}                 one lead with its timeline and calls
  PATCH /api/leads/{id}                 change stage, temperature, owner or follow-up date
  POST  /api/leads/{id}/notes           add a note
  POST  /api/leads/{id}/follow-up-call  a person asks for the lead to be called again now

Needs the Campaign Results page. An Admin sees every lead of the organisation. A User sees the leads they own and the leads
of campaigns they may see. Another organisation's lead looks exactly like one that does not exist (404)."""

import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.call import Call
from app.models.campaign import Campaign
from app.models.lead import LEAD_STAGES, OPEN_STAGES, Lead, LeadActivity
from app.models.user import User
from app.routers.campaigns import _csv_cell
from app.schemas.lead import (
    FollowUpCallResult,
    LeadActivityOut,
    LeadCallOut,
    LeadDetail,
    LeadList,
    LeadNoteCreate,
    LeadOut,
    LeadSummary,
    LeadUpdate,
)
from app.services import access, lead_scoring, leads as svc
from app.services.dial_gateway import digits
from app.services.tenancy import Context, get_context, require_page

router = APIRouter(prefix="/api/leads", tags=["leads"], dependencies=[Depends(require_page("campaign_results"))])

EXPORT_LIMIT = 20000
_TEMPERATURE_RANK = case((Lead.temperature == "hot", 0), (Lead.temperature == "warm", 1), (Lead.temperature == "cold", 2), else_=3)


def _visible(stmt, ctx: Context):
    stmt = stmt.where(Lead.tenant_id == ctx.tenant_id)
    if ctx.is_admin:
        return stmt
    campaigns = select(Campaign.id).where(access.visibility_clause(Campaign, ctx.user)).correlate(None)
    return stmt.where(or_(Lead.owner_user_id == ctx.user.id, Lead.last_campaign_id.in_(campaigns)))


def _get(db: Session, lead_id: uuid.UUID, ctx: Context) -> Lead:
    lead = db.scalar(_visible(select(Lead).where(Lead.id == lead_id), ctx))
    if lead is None:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead


def _outs(db: Session, rows: list[Lead]) -> list[LeadOut]:
    owner_ids = {r.owner_user_id for r in rows if r.owner_user_id}
    campaign_ids = {r.last_campaign_id for r in rows if r.last_campaign_id}
    owners = dict(db.execute(select(User.id, User.name).where(User.id.in_(owner_ids))).all()) if owner_ids else {}
    campaigns = dict(db.execute(select(Campaign.id, Campaign.name).where(Campaign.id.in_(campaign_ids))).all()) if campaign_ids else {}
    return [
        LeadOut(
            id=r.id, name=r.name, phone=r.phone, email=r.email, temperature=r.temperature, temperature_source=r.temperature_source,
            temperature_reason=r.temperature_reason, stage=r.stage, lost_reason=r.lost_reason, owner_user_id=r.owner_user_id,
            owner_name=owners.get(r.owner_user_id), next_follow_up_at=r.next_follow_up_at, follow_up_attempts=r.follow_up_attempts,
            last_campaign_id=r.last_campaign_id, last_campaign_name=campaigns.get(r.last_campaign_id), last_call_id=r.last_call_id,
            last_contacted_at=r.last_contacted_at, converted_at=r.converted_at, created_at=r.created_at, updated_at=r.updated_at,
        )
        for r in rows
    ]


def _filtered(
    ctx: Context, temperature: str | None, stage: str | None, owner: str | None, campaign_id: uuid.UUID | None, due: bool, q: str | None
):
    stmt = _visible(select(Lead), ctx)
    if temperature:
        stmt = stmt.where(Lead.temperature.is_(None)) if temperature == "unrated" else stmt.where(Lead.temperature == temperature)
    if stage:
        stmt = stmt.where(Lead.stage == stage)
    if owner == "me":
        stmt = stmt.where(Lead.owner_user_id == ctx.user.id)
    elif owner == "none":
        stmt = stmt.where(Lead.owner_user_id.is_(None))
    elif owner:
        try:
            stmt = stmt.where(Lead.owner_user_id == uuid.UUID(owner))
        except ValueError:
            raise HTTPException(status_code=422, detail="owner must be me, none or a user id")
    if campaign_id:
        stmt = stmt.where(Lead.last_campaign_id == campaign_id)
    if due:
        stmt = stmt.where(Lead.stage.in_(OPEN_STAGES), Lead.next_follow_up_at.is_not(None), Lead.next_follow_up_at <= datetime.now(timezone.utc))
    if q and q.strip():
        needle = digits(q)
        like = f"%{q.strip()}%"
        stmt = stmt.where(Lead.name.ilike(like) | (Lead.phone_digits.contains(needle) if len(needle) >= 3 else Lead.name.ilike(like)))
    return stmt


_ORDER = (_TEMPERATURE_RANK, Lead.next_follow_up_at.asc().nulls_last(), Lead.updated_at.desc())


@router.get("", response_model=LeadList)
def list_leads(
    temperature: str | None = Query(default=None, pattern="^(hot|warm|cold|unrated)$"),
    stage: str | None = Query(default=None, pattern="^(new|contacted|interested|follow_up|won|lost)$"),
    owner: str | None = Query(default=None, max_length=40, description="me, none or a user id"),
    campaign_id: uuid.UUID | None = None,
    due: bool = False,
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    ctx: Context = Depends(get_context),
):
    stmt = _filtered(ctx, temperature, stage, owner, campaign_id, due, q)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(*_ORDER).offset((page - 1) * page_size).limit(page_size)).all()
    return LeadList(items=_outs(db, list(rows)), total=total, page=page, page_size=page_size)


@router.get("/summary", response_model=LeadSummary)
def lead_summary(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    counts = {"hot": 0, "warm": 0, "cold": 0, "unrated": 0}
    for temperature, n in db.execute(_visible(select(Lead.temperature, func.count()), ctx).group_by(Lead.temperature)).all():
        counts[temperature if temperature in counts else "unrated"] += n
    by_stage = {s: 0 for s in LEAD_STAGES}
    for stage, n in db.execute(_visible(select(Lead.stage, func.count()), ctx).group_by(Lead.stage)).all():
        by_stage[stage] = by_stage.get(stage, 0) + n
    due = db.scalar(_visible(select(func.count()).select_from(Lead), ctx).where(
        Lead.stage.in_(OPEN_STAGES), Lead.next_follow_up_at.is_not(None), Lead.next_follow_up_at <= datetime.now(timezone.utc)
    )) or 0
    return LeadSummary(total=sum(counts.values()), due=due, by_stage=by_stage, **counts)


@router.get("/export")
def export_leads(
    temperature: str | None = Query(default=None, pattern="^(hot|warm|cold|unrated)$"),
    stage: str | None = Query(default=None, pattern="^(new|contacted|interested|follow_up|won|lost)$"),
    owner: str | None = Query(default=None, max_length=40),
    campaign_id: uuid.UUID | None = None,
    due: bool = False,
    q: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    ctx: Context = Depends(get_context),
):
    rows = list(db.scalars(_filtered(ctx, temperature, stage, owner, campaign_id, due, q).order_by(*_ORDER).limit(EXPORT_LIMIT)).all())
    outs = _outs(db, rows)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Name", "Phone", "Email", "Temperature", "Reason", "Stage", "Owner", "Next follow-up", "Follow-up calls", "Last campaign", "Last contacted", "Won at"])
    for o in outs:
        writer.writerow([_csv_cell(v) for v in (
            o.name, o.phone, o.email, o.temperature, o.temperature_reason, o.stage, o.owner_name,
            o.next_follow_up_at.isoformat() if o.next_follow_up_at else "", o.follow_up_attempts, o.last_campaign_name,
            o.last_contacted_at.isoformat() if o.last_contacted_at else "", o.converted_at.isoformat() if o.converted_at else "",
        )])
    return StreamingResponse(
        iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="leads.csv"'}
    )


@router.get("/{lead_id}", response_model=LeadDetail)
def get_lead(lead_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    lead = _get(db, lead_id, ctx)
    acts = db.scalars(select(LeadActivity).where(LeadActivity.lead_id == lead.id).order_by(LeadActivity.created_at.desc()).limit(200)).all()
    actor_ids = {a.actor_user_id for a in acts if a.actor_user_id}
    names = dict(db.execute(select(User.id, User.name).where(User.id.in_(actor_ids))).all()) if actor_ids else {}
    same_person = [Call.ad_hoc_caller_phone.in_([lead.phone, lead.phone_digits])]
    if lead.contact_id:
        same_person.append(Call.contact_id == lead.contact_id)
    if lead.last_call_id:
        same_person.append(Call.id == lead.last_call_id)
    calls = db.scalars(
        select(Call).where(Call.tenant_id == lead.tenant_id, Call.lead_temperature.is_not(None), or_(*same_person))
        .order_by(Call.started_at.desc()).limit(50)
    ).all()
    return LeadDetail(
        lead=_outs(db, [lead])[0],
        activities=[
            LeadActivityOut(id=a.id, kind=a.kind, actor_user_id=a.actor_user_id, actor_name=names.get(a.actor_user_id), body=a.body, detail=a.detail, created_at=a.created_at)
            for a in acts
        ],
        calls=[
            LeadCallOut(id=c.id, campaign_id=c.campaign_id, started_at=c.started_at, duration_sec=c.duration_sec, disposition=c.disposition,
                        lead_temperature=c.lead_temperature, lead_reason=c.lead_reason)
            for c in calls
        ],
    )


def _check_owner(db: Session, owner_id: uuid.UUID, ctx: Context) -> User:
    if not ctx.is_admin and owner_id != ctx.user.id:
        raise HTTPException(status_code=403, detail="Only an Admin can give a lead to someone else.")
    user = db.scalar(select(User).where(User.id == owner_id, User.tenant_id == ctx.tenant_id, User.is_active.is_(True)))
    if user is None:
        raise HTTPException(status_code=422, detail="Pick a person from your own organisation.")
    return user


@router.patch("/{lead_id}", response_model=LeadOut)
def update_lead(lead_id: uuid.UUID, payload: LeadUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    lead = _get(db, lead_id, ctx)
    fields = payload.model_fields_set
    if not fields:
        raise HTTPException(status_code=422, detail="Nothing to change")
    actor = ctx.user.id

    if "stage" in fields and payload.stage is not None:
        svc.set_stage(db, lead, payload.stage, actor_user_id=actor, lost_reason=payload.lost_reason)

    if "temperature" in fields and payload.temperature is not None:
        last = db.get(Call, lead.last_call_id) if lead.last_call_id else None
        reason = (payload.temperature_reason or lead.temperature_reason or "").strip()
        if last is not None and last.disposition not in ("in_progress", "no_answer", "failed"):
            lead_scoring.apply_score(db, last, payload.temperature, reason, "manual", actor_user_id=actor)  # updates the lead too
        elif lead.temperature != payload.temperature:
            before = lead.temperature
            lead.temperature, lead.temperature_source, lead.temperature_reason = payload.temperature, "manual", reason or None
            svc.add_activity(db, lead, "temperature", actor_user_id=actor, detail={"from": before, "to": payload.temperature, "source": "manual", "reason": reason or None})

    if "owner_user_id" in fields and payload.owner_user_id != lead.owner_user_id:
        new_owner = _check_owner(db, payload.owner_user_id, ctx) if payload.owner_user_id else None
        if payload.owner_user_id is None and not ctx.is_admin and lead.owner_user_id != actor:
            raise HTTPException(status_code=403, detail="Only an Admin can take a lead off someone else.")
        svc.add_activity(db, lead, "owner", actor_user_id=actor, detail={"from": str(lead.owner_user_id) if lead.owner_user_id else None, "to": str(payload.owner_user_id) if payload.owner_user_id else None, "to_name": new_owner.name if new_owner else None})
        lead.owner_user_id = payload.owner_user_id

    if "next_follow_up_at" in fields and payload.next_follow_up_at != lead.next_follow_up_at:
        if payload.next_follow_up_at is not None and lead.stage not in OPEN_STAGES:
            raise HTTPException(status_code=409, detail="A won or lost lead has no follow-up.")
        svc.add_activity(
            db, lead, "follow_up", actor_user_id=actor,
            detail={"action": "set" if payload.next_follow_up_at else "cleared", "at": payload.next_follow_up_at.isoformat() if payload.next_follow_up_at else None, "by": "person"},
        )
        lead.next_follow_up_at = payload.next_follow_up_at

    db.commit()
    db.refresh(lead)
    return _outs(db, [lead])[0]


@router.post("/{lead_id}/notes", response_model=LeadActivityOut, status_code=201)
def add_note(lead_id: uuid.UUID, payload: LeadNoteCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    lead = _get(db, lead_id, ctx)
    row = svc.add_activity(db, lead, "note", actor_user_id=ctx.user.id, body=payload.body.strip())
    db.commit()
    db.refresh(row)
    return LeadActivityOut(id=row.id, kind=row.kind, actor_user_id=row.actor_user_id, actor_name=ctx.user.name, body=row.body, detail=row.detail, created_at=row.created_at)


@router.post("/{lead_id}/follow-up-call", response_model=FollowUpCallResult)
def follow_up_call(lead_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """A person asks for this lead to be called again. The lead goes back in its campaign's queue; the campaign engine places
    the call inside the calling hours and only if the number may be called (do-not-disturb, consent, dial gateway)."""
    lead = _get(db, lead_id, ctx)
    reason = svc.requeue_lead(db, lead, datetime.now(timezone.utc), actor_user_id=ctx.user.id, force=True)
    if reason is not None:
        db.rollback()
        raise HTTPException(status_code=409, detail=reason)
    db.commit()
    db.refresh(lead)
    return FollowUpCallResult(queued=True, message="Added to the campaign's queue. It is called inside the campaign's calling hours.", lead=_outs(db, [lead])[0])
