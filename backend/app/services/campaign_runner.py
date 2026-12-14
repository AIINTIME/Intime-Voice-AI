"""Outbound campaign engine.

A campaign is one agent dialing a snapshot of contacts (`campaign_contacts`) inside a calling window, with a
concurrency cap and a retry policy. `run_campaign_loop` (started in app/main.py) calls `tick()` every few seconds;
each tick:

  1. reaps stale calls, then RECONCILES contacts whose call has ended (any way it ended: normal finish, dial
     failure, stale-call reaper) - this is poll-based on purpose so it needs no hook in the call finalizer;
  2. activates scheduled campaigns whose start time has come;
  3. dials for every `running` campaign that is inside its window: claims due contacts with FOR UPDATE SKIP LOCKED,
     re-checks DND/consent against the live contact, reserves a global call slot (call_guard) and places the call
     through the same trunk/caller-number resolution every other outbound path uses;
  4. completes campaigns with nothing left to do.

Rules live in small pure functions (window_open, apply_outcome, validate_settings, ...) so they are unit-tested
without a database or a phone.
"""

import asyncio
import logging
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.campaign import Campaign, CampaignContact
from app.models.contact import Contact
from app.services import call_context, campaign_csv, contact_pii, dial_gateway, livekit_dispatch
from app.services import leads as leads_service
from app.services.call_guard import reap_stale_active_call, reserve_call_slot, within_outbound_window
from app.services.integration_events import emit_call_ended
from app.services.livekit_inbound import resolve_outbound_caller_number, resolve_outbound_trunk_id
from app.tenant_guard import bind_session, unbind_session

logger = logging.getLogger("campaign_runner")

DAY_KEYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
RETRYABLE_DISPOSITIONS = ("no_answer", "failed")  # the only "didn't connect" results the platform produces today
CPS_SPACING_SECONDS = 1.1  # Vobiz: 1 call per second; same constant as the scheduler
MAX_CONSECUTIVE_DIAL_ERRORS = 3  # a broken trunk must not burn the whole list: pause the campaign after this many in a row
_HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class CampaignError(ValueError):
    """A request the campaign rules refuse; the message is safe to show the user."""


def _now() -> datetime:
    return datetime.now(timezone.utc)


# --------------------------------------------------------------------------------------------
# Pure rules
# --------------------------------------------------------------------------------------------


def validate_settings(
    *,
    window_days: list[str],
    window_start: str,
    window_end: str,
    tz: str,
    max_concurrency: int,
    max_attempts: int,
    retry_delay_minutes: int,
    follow_up_delay_hours: int = 24,
    max_follow_ups: int = 2,
) -> None:
    """Raises CampaignError if the calling window / pacing / retry settings aren't acceptable. The hour limits
    (settings.campaign_earliest_hour / latest_hour) are enforced here AND again at dial time."""
    if not window_days or any(d not in DAY_KEYS for d in window_days):
        raise CampaignError("Pick at least one calling day (mon-sun).")
    if not (_HHMM.match(window_start) and _HHMM.match(window_end)):
        raise CampaignError("Calling hours must look like 09:00.")
    if window_start >= window_end:
        raise CampaignError("The calling window must end after it starts.")
    earliest, latest = f"{settings.campaign_earliest_hour:02d}:00", f"{settings.campaign_latest_hour:02d}:00"
    if window_start < earliest or window_end > latest:
        raise CampaignError(f"Campaigns may only call between {earliest} and {latest} (local time of the contacts).")
    try:
        ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise CampaignError(f"'{tz}' isn't a known timezone (use e.g. Asia/Kolkata).")
    if not 1 <= max_concurrency <= settings.max_active_calls:
        raise CampaignError(f"Concurrency must be between 1 and {settings.max_active_calls} (the account's call limit).")
    if not 1 <= max_attempts <= 5:
        raise CampaignError("Attempts per contact must be between 1 and 5.")
    if not 1 <= retry_delay_minutes <= 1440:
        raise CampaignError("Retry delay must be between 1 minute and 24 hours.")
    if not 1 <= follow_up_delay_hours <= 168:
        raise CampaignError("Follow-up delay must be between 1 hour and 7 days.")
    if not 1 <= max_follow_ups <= 5:
        raise CampaignError("Follow-up calls per lead must be between 1 and 5.")


def window_open(c: Campaign, now_utc: datetime) -> bool:
    """Whether `c` may dial right now: allowed day, inside its hours, and inside the server-wide hour limits.
    Anything unreadable fails CLOSED (no calls) - unlike the agent window, a campaign is bulk calling."""
    try:
        local = now_utc.astimezone(ZoneInfo(c.timezone))
    except (ZoneInfoNotFoundError, ValueError):
        return False
    if DAY_KEYS[local.weekday()] not in (c.window_days or []):
        return False
    hhmm = local.strftime("%H:%M")
    earliest, latest = f"{settings.campaign_earliest_hour:02d}:00", f"{settings.campaign_latest_hour:02d}:00"
    return max(c.window_start, earliest) <= hhmm < min(c.window_end, latest)


def apply_outcome(cc: CampaignContact, c: Campaign, disposition: str, now: datetime) -> None:
    """Moves one contact on after a call attempt finished with `disposition`. Connected (anything that is not a
    plain no-answer/failure, e.g. 'completed', 'Qualified Lead') -> completed. no_answer/failed -> retry later
    while attempts remain and the campaign is still active, else failed."""
    cc.last_disposition = disposition
    if disposition not in RETRYABLE_DISPOSITIONS:
        cc.status = "completed"
        return
    if c.status in ("running", "paused") and cc.attempts < c.max_attempts:
        cc.status = "pending"
        cc.next_attempt_at = now + timedelta(minutes=c.retry_delay_minutes)
    else:
        cc.status = "failed"


def can_transition(status: str, action: str) -> bool:
    return {
        "start": status in ("draft",),
        "pause": status == "running",
        "resume": status == "paused",
        "stop": status in ("scheduled", "running", "paused"),
    }.get(action, False)


# --------------------------------------------------------------------------------------------
# Audience
# --------------------------------------------------------------------------------------------


def audience_query(client: str | None, tags: list[str], visible_to=None):
    """The contacts a campaign would dial. `visible_to` is the signed-in caller's tenancy Context when a person starts or
    previews a campaign from the app: a User then only reaches the contacts they may see (an Admin: the whole tenant).
    The background runner passes nothing and works on the campaign's own saved list, as before."""
    stmt = select(Contact).where(Contact.deleted_at.is_(None))
    if visible_to is not None:
        from app.services.tenancy import scope  # local import: tenancy pulls in the login service

        stmt = scope(stmt, Contact, visible_to)
    if client:
        stmt = stmt.where(Contact.client == client)
    if tags:
        stmt = stmt.where(or_(*[Contact.tags.any(t) for t in tags]))
    return stmt.order_by(Contact.created_at, Contact.id)


def classify_contact(contact: Contact, *, skip_dnd: bool, require_consent: bool) -> str | None:
    """None = dialable, otherwise the reason it is skipped."""
    if not (contact_pii.plain_phone(contact) or "").strip():
        return "no_phone"
    if skip_dnd and contact.dnd_status == "flagged":
        return "dnd"
    if require_consent and contact.consent_status != "captured":
        return "no_consent"
    return None


def preview_audience(db: Session, *, client: str | None, tags: list[str], skip_dnd: bool, require_consent: bool, visible_to=None) -> dict:
    seen: set[str] = set()
    out = {"matching": 0, "dialable": 0, "duplicates": 0, "skipped": {"dnd": 0, "no_consent": 0, "no_phone": 0}}
    for contact in db.scalars(audience_query(client, tags, visible_to)).all():
        out["matching"] += 1
        phone = (contact_pii.plain_phone(contact) or "").strip()
        if phone and phone in seen:
            out["duplicates"] += 1
            continue
        reason = classify_contact(contact, skip_dnd=skip_dnd, require_consent=require_consent)
        if phone:
            seen.add(phone)
        if reason:
            out["skipped"][reason] += 1
        else:
            out["dialable"] += 1
    return out


def build_contacts(db: Session, c: Campaign, visible_to=None) -> int:
    """Snapshots the audience into campaign_contacts (deduplicated by phone). Skipped contacts are kept, with
    the reason, so the compliance work is visible. Returns how many are dialable."""
    now = _now()
    seen: set[str] = set()
    dialable = 0
    position = 0
    for contact in db.scalars(audience_query(c.client, list(c.audience_tags or []), visible_to)).all():
        phone = (contact_pii.plain_phone(contact) or "").strip()
        if phone and phone in seen:
            continue
        position += 1
        reason = classify_contact(contact, skip_dnd=c.skip_dnd, require_consent=c.require_consent)
        if phone:
            seen.add(phone)
        db.add(
            CampaignContact(
                campaign_id=c.id,
                contact_id=contact.id,
                phone=phone or f"missing-{contact.id}",
                name=contact_pii.plain_name(contact) or "",
                status="skipped" if reason else "pending",
                skip_reason=reason,
                # Due immediately, and a microsecond per row keeps the dial order equal to the list order (the engine dials by
                # next_attempt_at), so a campaign works through its contacts in a predictable sequence.
                next_attempt_at=now - timedelta(seconds=10) + timedelta(microseconds=position),
            )
        )
        if not reason:
            dialable += 1
    db.flush()
    return dialable


def import_csv_rows(db: Session, c: Campaign, rows: list[dict], country: str) -> int:
    """Stores CSV people inside the campaign only (contact_id stays NULL; Contacts is never written to). Re-validates
    everything - the browser's preview is not trusted. Optional tag filter: if the campaign names tags, only rows
    with ANY of those tags are kept. Numbers matching a saved Do-Not-Disturb contact are stored as skipped. Returns how
    many are dialable."""
    now = _now()
    flagged = campaign_csv.flagged_dnd_digits(db) if c.skip_dnd else set()
    preview = campaign_csv.build_preview(rows, country, flagged)
    wanted = set(c.audience_tags or [])
    dialable = 0
    position = 0
    for r in preview["rows"]:
        if wanted and not (wanted & set(r["tags"])):
            continue
        position += 1
        skipped = c.skip_dnd and campaign_csv.digits(r["phone"]) in flagged
        db.add(
            CampaignContact(
                campaign_id=c.id,
                contact_id=None,
                phone=r["phone"],
                name=r["name"] or "",
                email=r["email"],
                custom_fields=r["custom_fields"],
                tags=r["tags"],
                status="skipped" if skipped else "pending",
                skip_reason="dnd" if skipped else None,
                next_attempt_at=now - timedelta(seconds=10) + timedelta(microseconds=position),
            )
        )
        if not skipped:
            dialable += 1
    db.flush()
    return dialable


# --------------------------------------------------------------------------------------------
# Lifecycle (called by the API)
# --------------------------------------------------------------------------------------------


def launch(db: Session, c: Campaign, *, start_at: datetime | None, visible_to=None) -> None:
    """draft -> running (now) or scheduled (start_at in the future). Builds the contact snapshot."""
    if not can_transition(c.status, "start"):
        raise CampaignError(f"A {c.status} campaign can't be started.")
    agent = db.get(Agent, c.agent_id) if c.agent_id else None  # None: deleted for good
    if agent is None or agent.deleted_at is not None:
        raise CampaignError("The campaign's agent no longer exists.")
    if resolve_outbound_caller_number(db, agent.id) is None:
        raise CampaignError("This agent has no outbound phone number assigned. Add one under Telephony → Agent Mapping first.")
    if start_at is not None and start_at <= _now():
        start_at = None
    has_list = db.scalar(select(func.count()).select_from(CampaignContact).where(CampaignContact.campaign_id == c.id)) or 0
    if c.audience_source == "csv":
        # The uploaded people were stored when the campaign was created; just make sure someone can still be called.
        if not db.scalar(select(func.count()).select_from(CampaignContact).where(CampaignContact.campaign_id == c.id, CampaignContact.status == "pending")):
            raise CampaignError("Nobody in this campaign can be called.")
    else:
        if has_list:
            raise CampaignError("This campaign already has its contact list.")
        if build_contacts(db, c, visible_to) == 0:
            db.rollback()
            raise CampaignError("No dialable contacts match this audience (check the client/tags, DND and consent settings).")
    now = _now()
    if start_at:
        c.status, c.start_at = "scheduled", start_at
    else:
        c.status, c.start_at, c.started_at = "running", None, now


def stop(db: Session, c: Campaign) -> None:
    """Ends the campaign: nothing more is dialed; contacts not yet called are marked skipped. Calls already
    ringing/in progress are left to finish."""
    now = _now()
    c.status, c.completed_at = "stopped", now
    db.query(CampaignContact).filter(CampaignContact.campaign_id == c.id, CampaignContact.status == "pending").update(
        {"status": "skipped", "skip_reason": "campaign_stopped"}, synchronize_session=False
    )


def counters(db: Session, campaign_id: uuid.UUID) -> dict:
    rows = dict(db.execute(select(CampaignContact.status, func.count()).where(CampaignContact.campaign_id == campaign_id).group_by(CampaignContact.status)).all())
    attempted, attempts = db.execute(
        select(func.count().filter(CampaignContact.attempts > 0), func.coalesce(func.sum(CampaignContact.attempts), 0)).where(CampaignContact.campaign_id == campaign_id)
    ).one()
    total = sum(rows.values())
    pending, dialing = rows.get("pending", 0), rows.get("dialing", 0)
    completed, failed, skipped = rows.get("completed", 0), rows.get("failed", 0), rows.get("skipped", 0)
    reachable = total - skipped  # contacts that were ever eligible to be called
    done = completed + failed
    return {
        "total": total,
        "pending": pending,
        "dialing": dialing,
        "completed": completed,
        "failed": failed,
        "skipped": skipped,
        "attempted": attempted,
        "dial_attempts": int(attempts),
        "progress_pct": round(100 * done / reachable) if reachable else 0,
        "connect_rate_pct": round(100 * completed / (completed + failed)) if (completed + failed) else 0,
    }


# --------------------------------------------------------------------------------------------
# Engine
# --------------------------------------------------------------------------------------------


def reconcile_finished_calls(db: Session, now: datetime, only: set[uuid.UUID] | None = None) -> int:
    """Contacts stuck in `dialing` whose call has ended get their outcome applied. Also frees contacts whose
    Call row has vanished (so one lost row can never wedge a campaign). `only` limits it to those campaigns."""
    n = 0
    stmt = (
        select(CampaignContact, Call)
        .join(Call, Call.id == CampaignContact.last_call_id)
        .where(CampaignContact.status == "dialing", Call.disposition != "in_progress")
    )
    if only is not None:
        stmt = stmt.where(CampaignContact.campaign_id.in_(only))
    rows = db.execute(stmt).all()
    for cc, call in rows:
        c = db.get(Campaign, cc.campaign_id)
        apply_outcome(cc, c, call.disposition, now)
        n += 1
    orphan_cutoff = now - timedelta(minutes=settings.max_call_age_minutes + 5)
    orphan_stmt = select(CampaignContact).where(CampaignContact.status == "dialing", CampaignContact.last_attempt_at < orphan_cutoff)
    if only is not None:
        orphan_stmt = orphan_stmt.where(CampaignContact.campaign_id.in_(only))
    for cc in db.scalars(orphan_stmt).all():
        if cc.last_call_id is None or db.get(Call, cc.last_call_id) is None:
            cc.status, cc.next_attempt_at = "pending", now
            n += 1
    if n:
        db.commit()
    return n


def activate_due_scheduled(db: Session, now: datetime, only: set[uuid.UUID] | None = None) -> int:
    stmt = select(Campaign).where(Campaign.status == "scheduled", Campaign.start_at <= now)
    if only is not None:
        stmt = stmt.where(Campaign.id.in_(only))
    due = db.scalars(stmt).all()
    for c in due:
        c.status, c.started_at = "running", now
    if due:
        db.commit()
    return len(due)


def complete_finished(db: Session, now: datetime, only: set[uuid.UUID] | None = None) -> int:
    n = 0
    stmt = select(Campaign).where(Campaign.status == "running")
    if only is not None:
        stmt = stmt.where(Campaign.id.in_(only))
    for c in db.scalars(stmt).all():
        open_left = db.scalar(
            select(func.count()).select_from(CampaignContact).where(CampaignContact.campaign_id == c.id, CampaignContact.status.in_(("pending", "dialing")))
        )
        if not open_left:
            c.status, c.completed_at = "completed", now
            n += 1
    if n:
        db.commit()
    return n


def _skip(cc: CampaignContact, reason: str) -> None:
    cc.status, cc.skip_reason = "skipped", reason


def dial_for_campaign(db: Session, c: Campaign, now: datetime) -> int:
    """Places as many calls as this campaign may place right now. Returns how many were dialed."""
    if not window_open(c, now):
        return 0
    agent = db.get(Agent, c.agent_id) if c.agent_id else None  # None: deleted for good
    if agent is None or agent.deleted_at is not None:
        logger.warning("[campaign=%s] AGENT_GONE - pausing", c.id)
        c.status = "paused"
        db.commit()
        return 0
    if not within_outbound_window(agent, now):
        return 0
    from_number = resolve_outbound_caller_number(db, agent.id)
    if from_number is None:
        logger.warning("[campaign=%s] NO_OUTBOUND_NUMBER agent=%s - waiting", c.id, agent.id)
        return 0

    in_flight = db.scalar(select(func.count()).select_from(CampaignContact).where(CampaignContact.campaign_id == c.id, CampaignContact.status == "dialing")) or 0
    free = c.max_concurrency - in_flight
    dialed = 0
    consecutive_errors = 0
    while free > 0:
        if not reserve_call_slot(db):  # global cap (settings.max_active_calls); releases its lock when False
            break
        cc = db.scalars(
            select(CampaignContact)
            .where(CampaignContact.campaign_id == c.id, CampaignContact.status == "pending", CampaignContact.next_attempt_at <= now)
            .order_by(CampaignContact.next_attempt_at, CampaignContact.id)
            .limit(1)
            .with_for_update(skip_locked=True)
        ).first()
        if cc is None:
            db.rollback()  # nothing due: release the slot reservation's lock
            break

        # Compliance is re-checked against the LIVE contact at dial time (it may have been flagged DND, or
        # deleted, since the list was snapshotted).
        contact = db.get(Contact, cc.contact_id) if cc.contact_id else None
        if contact is None and c.skip_dnd and campaign_csv.is_dnd_flagged(db, cc.phone):
            _skip(cc, "dnd")  # a CSV person whose number is (now) marked Do-Not-Disturb in Contacts
            db.commit()
            continue
        if contact is not None:
            reason = "deleted" if contact.deleted_at else classify_contact(contact, skip_dnd=c.skip_dnd, require_consent=c.require_consent)
            if reason:
                _skip(cc, reason)
                db.commit()
                continue

        # Dial gateway (app/services/dial_gateway.py): the one checkpoint before the carrier. It covers numbers that are on
        # the do-not-call list but are not a saved contact, and a contact deleted after being flagged. Checked before a Call
        # row is created. A refused number is skipped as "dnd" and the slot is released by the commit.
        try:
            ticket = dial_gateway.authorize(db, tenant_id=c.tenant_id, phone=cc.phone, origin="campaign")
        except dial_gateway.DialRefused as e:
            logger.warning("[campaign=%s] DIAL_GATEWAY_REFUSED reason=%s", c.id, e.reason)
            if e.reason == dial_gateway.REASON_ERROR:
                # The check itself broke (not this person's fault): try this contact again in a minute instead of
                # skipping them for good, and do not pick the same row again in this pass.
                cc.next_attempt_at = _now() + timedelta(minutes=1)
            else:
                _skip(cc, "dnd")
            db.commit()
            continue

        call = Call(
            tenant_id=c.tenant_id,
            contact_id=cc.contact_id,
            agent_id=agent.id,
            campaign_id=c.id,
            campaign_contact_id=cc.id,
            placed_by_user_id=c.created_by_user_id,  # the campaign's creator (None for an old campaign or a deleted user)
            direction="outbound",
            started_at=now,
            disposition="in_progress",
            ad_hoc_caller_name=cc.name if cc.contact_id is None else None,
            ad_hoc_caller_phone=cc.phone if cc.contact_id is None else None,
            ad_hoc_context=call_context.ad_hoc_context(cc.email, cc.custom_fields) if cc.contact_id is None else None,
        )
        db.add(call)
        db.flush()
        cc.status, cc.attempts, cc.last_attempt_at, cc.last_call_id = "dialing", cc.attempts + 1, now, call.id
        db.commit()  # BEFORE dispatching: LiveKit's job must be able to see the Call row (same as scheduler.py)
        logger.info("[call=%s] CAMPAIGN_DIAL campaign=%s contact=%s attempt=%s", call.id, c.id, cc.id, cc.attempts)

        try:
            result = livekit_dispatch.place_call_sync(
                to=cc.phone,
                call_id=call.id,
                ticket=ticket,
                from_number=from_number,
                trunk_id=resolve_outbound_trunk_id(db, from_number),
            )
        except livekit_dispatch.LiveKitNotConfigured as e:
            # A setup problem, not this contact's fault: undo the attempt and pause so the list isn't burned.
            logger.warning("[campaign=%s] LIVEKIT_NOT_CONFIGURED - pausing: %s", c.id, e)
            db.delete(call)
            cc.status, cc.attempts, cc.last_call_id = "pending", cc.attempts - 1, None
            c.status = "paused"
            db.commit()
            return dialed
        except Exception as e:
            logger.exception("[call=%s] CAMPAIGN_DIAL_FAILED", call.id)
            call.disposition, call.ended_at = "failed", _now()
            emit_call_ended(db, call)
            apply_outcome(cc, c, "failed", _now())
            logger.info("[campaign=%s] dial error recorded: %s", c.id, str(e)[:120])
            consecutive_errors += 1
            if consecutive_errors >= MAX_CONSECUTIVE_DIAL_ERRORS:
                logger.error("[campaign=%s] %s DIAL ERRORS IN A ROW - pausing the campaign (check the SIP trunk)", c.id, consecutive_errors)
                c.status = "paused"
                db.commit()
                return dialed
            db.commit()
            continue

        call.vobiz_call_uuid = result.get("request_uuid")
        db.commit()
        consecutive_errors = 0
        dialed += 1
        free -= 1
        if free > 0:
            time.sleep(CPS_SPACING_SECONDS)  # provider CPS limit; this runs in a worker thread, not the event loop
    return dialed


def tick(only: set[uuid.UUID] | None = None) -> dict:
    """One engine pass. Safe to call repeatedly and from several workers. `only` (campaign ids) restricts the pass
    to those campaigns - used by tests so a check can never touch someone else's live campaign."""
    db = SessionLocal()
    try:
        now = _now()
        reap_stale_active_call(db)
        reconciled = reconcile_finished_calls(db, now, only)
        activated = activate_due_scheduled(db, now, only)
        try:
            # Leads due for an automatic follow-up go back in their campaign's queue (app/services/leads.py); the dial
            # loop below then calls them under the usual window, consent, do-not-disturb and gateway rules.
            leads_service.requeue_due_follow_ups(db, now, only)
        except Exception:
            db.rollback()
            logger.exception("LEAD_FOLLOW_UP_PASS_FAILED")
        dialed = 0
        running = select(Campaign).where(Campaign.status == "running")
        if only is not None:
            running = running.where(Campaign.id.in_(only))
        for c in db.scalars(running).all():
            try:
                # Each campaign is dialed inside ITS tenant: its contacts, its agent's numbers, its Do-Not-Disturb list and the
                # Call rows it creates never mix with another tenant's (app/tenant_guard.py).
                bind_session(db, c.tenant_id)
                dialed += dial_for_campaign(db, c, now)
            except Exception:
                db.rollback()
                logger.exception("[campaign=%s] CAMPAIGN_TICK_FAILED", c.id)  # one bad campaign never stalls the others
            finally:
                unbind_session(db)
        completed = complete_finished(db, _now(), only)
        return {"reconciled": reconciled, "activated": activated, "dialed": dialed, "completed": completed}
    finally:
        db.close()


async def run_campaign_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(tick)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Campaign loop iteration failed")
        await asyncio.sleep(settings.campaign_tick_seconds)
