"""Leads: one CRM card per person, built from scored campaign calls (see app/models/lead.py).

Rules in plain words:
  * A call scored hot, warm or cold creates or updates the person's lead (record_score, called from lead_scoring.apply_score).
  * The AI never overwrites a temperature a person set, and a stage moves by itself only from new or contacted.
  * Won and lost are set only by a person. Every change writes a LeadActivity (who, what, when).
  * Automatic follow-up is per campaign (Campaign.auto_follow_up, off by default). When a lead is due, its contact in the
    campaign goes back to "pending", so the normal campaign engine calls it: campaign window, agent window, consent,
    do-not-disturb, the dial gateway and the call-per-second pacing all apply as for any other call.
"""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.call import Call
from app.models.campaign import Campaign, CampaignContact
from app.models.contact import Contact
from app.models.lead import LEAD_STAGES, OPEN_STAGES, Lead, LeadActivity
from app.services.dial_gateway import digits

logger = logging.getLogger("leads")

TEMPERATURES = ("hot", "warm", "cold")
FOLLOW_UP_TEMPERATURES = ("hot", "warm")  # a cold lead is never followed up automatically
MIN_DIGITS = 7


def _now() -> datetime:
    return datetime.now(timezone.utc)


def add_activity(
    db: Session, lead: Lead, kind: str, *, actor_user_id=None, body: str | None = None, detail: dict | None = None
) -> LeadActivity:
    row = LeadActivity(tenant_id=lead.tenant_id, lead_id=lead.id, kind=kind, actor_user_id=actor_user_id, body=body, detail=detail)
    db.add(row)
    return row


def _person_of(db: Session, call: Call) -> tuple[str, str, str | None, object]:
    """(phone, name, email, contact_id) of whoever this call was with."""
    if call.contact_id:
        contact = db.get(Contact, call.contact_id)
        if contact is not None:
            return contact.phone or "", contact.name or "", contact.email, contact.id
    return call.ad_hoc_caller_phone or "", call.ad_hoc_caller_name or "", (call.ad_hoc_context or {}).get("email"), None


def find_lead(db: Session, tenant_id, phone_digits: str) -> Lead | None:
    return db.scalar(select(Lead).where(Lead.tenant_id == tenant_id, Lead.phone_digits == phone_digits))


def _auto_follow_up_due(campaign: Campaign | None, lead: Lead, temperature: str, now: datetime) -> datetime | None:
    """When this lead should be called again by itself, or None. Needs the campaign switch, a hot or warm lead that is
    still open, no date already set, and follow-ups left."""
    if campaign is None or not campaign.auto_follow_up:
        return None
    if temperature not in FOLLOW_UP_TEMPERATURES or lead.stage not in OPEN_STAGES:
        return None
    if lead.next_follow_up_at is not None or lead.follow_up_attempts >= campaign.max_follow_ups:
        return None
    return now + timedelta(hours=campaign.follow_up_delay_hours)


def record_score(
    db: Session, call: Call, temperature: str, reason: str, source: str, *, actor_user_id=None
) -> Lead | None:
    """Creates or updates the lead for `call`'s person after the call was scored. No commit. None when the call has no
    readable phone number (nothing to key a lead on)."""
    if temperature not in TEMPERATURES:
        raise ValueError(f"unknown temperature {temperature!r}")
    phone, name, email, contact_id = _person_of(db, call)
    d = digits(phone)
    if len(d) < MIN_DIGITS:
        return None
    now = _now()
    lead = find_lead(db, call.tenant_id, d)
    created = lead is None
    if created:
        lead = Lead(tenant_id=call.tenant_id, phone_digits=d, phone=f"+{d}", name=name, email=email, contact_id=contact_id, stage="new", follow_up_attempts=0)
        db.add(lead)
        db.flush()
    else:
        if name and not lead.name:
            lead.name = name
        if email and not lead.email:
            lead.email = email
        if contact_id and not lead.contact_id:
            lead.contact_id = contact_id

    before = lead.temperature
    if not (source == "ai" and lead.temperature_source == "manual"):
        lead.temperature, lead.temperature_source, lead.temperature_reason = temperature, source, (reason or None)
        if before != temperature or created:
            add_activity(
                db, lead, "temperature", actor_user_id=actor_user_id,
                detail={"from": before, "to": temperature, "source": source, "reason": reason or None, "call_id": str(call.id)},
            )
    lead.last_call_id, lead.last_campaign_id, lead.last_contacted_at = call.id, call.campaign_id, now

    if lead.stage in ("new", "contacted"):
        target = "contacted" if lead.temperature == "cold" else "interested"
        if lead.stage == "new" or target == "interested":
            if lead.stage != target:
                add_activity(db, lead, "stage", detail={"from": lead.stage, "to": target, "source": "system"})
                lead.stage = target

    campaign = db.get(Campaign, call.campaign_id) if call.campaign_id else None
    due = _auto_follow_up_due(campaign, lead, lead.temperature or temperature, now)
    if due is not None:
        lead.next_follow_up_at = due
        add_activity(db, lead, "follow_up", detail={"action": "scheduled", "at": due.isoformat(), "by": "auto"})
    return lead


def record_score_safely(db: Session, call: Call, temperature: str, reason: str, source: str, *, actor_user_id=None) -> None:
    """record_score inside a savepoint: a failure here is logged and never breaks scoring or the end of a call."""
    if db is None:
        return
    try:
        with db.begin_nested():
            record_score(db, call, temperature, reason, source, actor_user_id=actor_user_id)
    except Exception:
        logger.exception("[call=%s] LEAD_UPDATE_FAILED", call.id)


def set_stage(db: Session, lead: Lead, stage: str, *, actor_user_id=None, lost_reason: str | None = None) -> bool:
    """A person moves the lead. Won stamps the conversion (and the last call, so Campaign Results agrees). Returns
    whether anything changed."""
    if stage not in LEAD_STAGES:
        raise ValueError(f"unknown stage {stage!r}")
    if stage == lead.stage and (stage != "lost" or lost_reason is None):
        return False
    before = lead.stage
    lead.stage = stage
    lead.lost_reason = (lost_reason or "").strip()[:240] or None if stage == "lost" else None
    now = _now()
    if stage == "won":
        lead.converted_at = now
        lead.next_follow_up_at = None
        last = db.get(Call, lead.last_call_id) if lead.last_call_id else None
        if last is not None and last.lead_temperature is not None and last.lead_converted_at is None:
            last.lead_converted_at = now
    else:
        if before == "won":
            lead.converted_at = None
        if stage == "lost":
            lead.next_follow_up_at = None
    add_activity(db, lead, "stage", actor_user_id=actor_user_id, detail={"from": before, "to": stage, "lost_reason": lead.lost_reason})
    return True


def requeue_lead(db: Session, lead: Lead, now: datetime, *, actor_user_id=None, force: bool = False) -> str | None:
    """Puts the lead's person back in their campaign's call queue. Returns None when queued, else a short reason in plain
    words. `force` is a person pressing "Call again": it ignores the campaign's automatic switch and its follow-up
    limit (a person approved this call), but never the calling window, do-not-disturb, consent or the dial gateway,
    because the campaign engine still checks those when it dials."""
    if lead.stage not in OPEN_STAGES:
        return "This lead is already won or lost."
    campaign = db.get(Campaign, lead.last_campaign_id) if lead.last_campaign_id else None
    if campaign is None:
        return "The campaign this lead came from no longer exists."
    if campaign.status in ("stopped", "draft", "scheduled"):
        return f"The campaign is {campaign.status}, so it will not call."
    if not force:
        if not campaign.auto_follow_up:
            return "Automatic follow-up is off for this campaign."
        if lead.follow_up_attempts >= campaign.max_follow_ups:
            return "The follow-up limit for this campaign is reached."
    call = db.get(Call, lead.last_call_id) if lead.last_call_id else None
    cc = db.get(CampaignContact, call.campaign_contact_id) if call is not None and call.campaign_contact_id else None
    if cc is None or cc.campaign_id != campaign.id:
        return "The campaign's list no longer has this person."
    if cc.status in ("pending", "dialing"):
        return "This person is already waiting to be called."
    cc.status, cc.attempts, cc.next_attempt_at, cc.skip_reason = "pending", 0, now, None
    if campaign.status == "completed":
        campaign.status, campaign.completed_at = "running", None  # the engine completes it again when the list is done
    lead.follow_up_attempts += 1
    lead.next_follow_up_at = None
    add_activity(
        db, lead, "follow_up", actor_user_id=actor_user_id,
        detail={"action": "queued", "by": "person" if actor_user_id else "auto", "campaign_id": str(campaign.id), "round": lead.follow_up_attempts},
    )
    return None


def requeue_due_follow_ups(db: Session, now: datetime, only: set | None = None) -> int:
    """One pass of automatic follow-up: every open lead whose date has come and whose campaign allows it goes back in
    the queue. A lead that cannot be queued for good (limit reached, campaign gone) has its date cleared with a note;
    one that is only waiting (already queued, campaign paused) keeps its date and is tried again next pass."""
    stmt = select(Lead).where(Lead.stage.in_(OPEN_STAGES), Lead.next_follow_up_at.is_not(None), Lead.next_follow_up_at <= now)
    if only is not None:
        stmt = stmt.where(Lead.last_campaign_id.in_(only))
    queued = 0
    for lead in db.scalars(stmt.limit(200)).all():
        campaign = db.get(Campaign, lead.last_campaign_id) if lead.last_campaign_id else None
        if campaign is not None and campaign.status == "paused":
            continue  # a person paused it: wait
        reason = requeue_lead(db, lead, now)
        if reason is None:
            queued += 1
        elif reason != "This person is already waiting to be called.":
            lead.next_follow_up_at = None
            add_activity(db, lead, "follow_up", detail={"action": "not_queued", "reason": reason, "by": "auto"})
    if queued or db.dirty or db.new:
        db.commit()
    return queued
