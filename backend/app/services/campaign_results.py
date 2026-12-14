"""Read-only numbers for the Campaign Results page: funnel, hot/warm/cold split, best time to call, lead list.

Definitions (kept deliberately simple and stated on the page):
  dialed       = every call placed by the campaign (retries count)
  answered     = calls that connected to a person (not no_answer / failed / still in progress)
  conversations= answered calls that lasted at least CONVERSATION_SECONDS
  hot/warm/cold= lead temperature on answered calls (AI or manual)
  converted    = leads a person (or CRM) marked as a real sale / booking
"""

import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import Integer, case, extract, func, select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.call import Call
from app.models.campaign import Campaign, CampaignContact
from app.models.contact import Contact
from app.services.agent_label import agent_label
from app.schemas.campaign_results import CampaignResults, FunnelStep, LeadRow, TimeBucket

CONVERSATION_SECONDS = 30
MIN_ANSWERED_FOR_RANKING = 30
LEAD_LIST_LIMIT = 25
NOT_CONNECTED = ("no_answer", "failed", "in_progress")


def pct(part: int, whole: int) -> int:
    return int(round(100 * part / whole)) if whole else 0


def _answered_expr():
    return Call.disposition.notin_(NOT_CONNECTED)


def _safe_tz(name: str) -> str:
    try:
        ZoneInfo(name)
        return name
    except (ZoneInfoNotFoundError, ValueError):
        return "UTC"


def _funnel(contacts_total: int, dialed: int, answered: int, conversations: int, warm_hot: int, hot: int, converted: int) -> list[FunnelStep]:
    raw = [
        ("contacts", "People in campaign", contacts_total),
        ("dialed", "Calls placed", dialed),
        ("answered", "Answered", answered),
        ("conversations", f"Talked {CONVERSATION_SECONDS}s+", conversations),
        ("warm_hot", "Warm or hot", warm_hot),
        ("hot", "Hot", hot),
        ("converted", "Converted", converted),
    ]
    steps: list[FunnelStep] = []
    prev: int | None = None
    for key, label, count in raw:
        steps.append(FunnelStep(key=key, label=label, count=count, pct_of_previous=pct(count, prev) if prev else None))
        prev = count
    return steps


def _buckets(db: Session, campaign_id: uuid.UUID, tz: str, *, weekday: bool) -> list[TimeBucket]:
    local = func.timezone(tz, Call.started_at)
    part = extract("isodow" if weekday else "hour", local).cast(Integer)
    rows = db.execute(
        select(
            part.label("b"),
            func.count().label("dialed"),
            func.sum(case((_answered_expr(), 1), else_=0)).label("answered"),
            func.sum(case((Call.lead_temperature == "hot", 1), else_=0)).label("hot"),
        )
        .where(Call.campaign_id == campaign_id)
        .group_by(part)
        .order_by(part)
    ).all()
    return [
        TimeBucket(bucket=int(r.b), dialed=int(r.dialed), answered=int(r.answered or 0), hot=int(r.hot or 0), answer_rate_pct=pct(int(r.answered or 0), int(r.dialed)))
        for r in rows
    ]


def _leads(db: Session, campaign_id: uuid.UUID) -> list[LeadRow]:
    order = case((Call.lead_temperature == "hot", 0), else_=1)
    rows = db.execute(
        select(Call, Contact.name, Contact.phone)
        .outerjoin(Contact, Contact.id == Call.contact_id)
        .where(Call.campaign_id == campaign_id, Call.lead_temperature.in_(("hot", "warm")))
        .order_by(order, Call.started_at.desc())
        .limit(LEAD_LIST_LIMIT)
    ).all()
    return [
        LeadRow(
            call_id=call.id,
            name=cname or call.ad_hoc_caller_name,
            phone=cphone or call.ad_hoc_caller_phone,
            temperature=call.lead_temperature,
            reason=call.lead_reason,
            source=call.lead_source,
            converted=call.lead_converted_at is not None,
            called_at=call.started_at,
        )
        for call, cname, cphone in rows
    ]


def build_results(db: Session, c: Campaign) -> CampaignResults:
    tz = _safe_tz(c.timezone)
    contacts_total = db.scalar(select(func.count()).select_from(CampaignContact).where(CampaignContact.campaign_id == c.id)) or 0
    answered_case = case((_answered_expr(), 1), else_=0)
    agg = db.execute(
        select(
            func.count().label("dialed"),
            func.sum(case((Call.disposition == "in_progress", 1), else_=0)).label("in_flight"),
            func.sum(answered_case).label("answered"),
            func.sum(case((_answered_expr() & (func.coalesce(Call.duration_sec, 0) >= CONVERSATION_SECONDS), 1), else_=0)).label("conversations"),
            func.sum(case((Call.lead_temperature == "hot", 1), else_=0)).label("hot"),
            func.sum(case((Call.lead_temperature == "warm", 1), else_=0)).label("warm"),
            func.sum(case((Call.lead_temperature == "cold", 1), else_=0)).label("cold"),
            func.sum(case((_answered_expr() & Call.lead_temperature.is_(None), 1), else_=0)).label("unscored"),
            func.sum(case((Call.lead_converted_at.is_not(None), 1), else_=0)).label("converted"),
            func.sum(case((_answered_expr(), func.coalesce(Call.duration_sec, 0)), else_=0)).label("answered_seconds"),
        ).where(Call.campaign_id == c.id)
    ).one()
    dialed, in_flight, answered = int(agg.dialed or 0), int(agg.in_flight or 0), int(agg.answered or 0)
    conversations, hot, warm, cold = int(agg.conversations or 0), int(agg.hot or 0), int(agg.warm or 0), int(agg.cold or 0)
    unscored, converted = int(agg.unscored or 0), int(agg.converted or 0)
    agent = db.get(Agent, c.agent_id) if c.agent_id else None
    return CampaignResults(
        campaign_id=c.id,
        name=c.name,
        status=c.status,
        agent_name=agent_label(agent),
        contacts_total=contacts_total,
        dialed=dialed,
        in_flight=in_flight,
        answered=answered,
        conversations=conversations,
        hot=hot,
        warm=warm,
        cold=cold,
        unscored=unscored,
        converted=converted,
        answer_rate_pct=pct(answered, dialed - in_flight),
        conversation_rate_pct=pct(conversations, answered),
        hot_rate_pct=pct(hot, answered),
        warm_or_hot_rate_pct=pct(hot + warm, answered),
        converted_rate_pct=pct(converted, answered),
        avg_call_seconds=int(round((agg.answered_seconds or 0) / answered)) if answered else 0,
        enough_data=answered >= MIN_ANSWERED_FOR_RANKING,
        funnel=_funnel(contacts_total, dialed, answered, conversations, hot + warm, hot, converted),
        by_hour=_buckets(db, c.id, tz, weekday=False),
        by_weekday=_buckets(db, c.id, tz, weekday=True),
        leads=_leads(db, c.id),
        timezone=tz,
        lead_rubric=c.lead_rubric,
    )
