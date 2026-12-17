"""The platform data that's exposed to the outside world — through the public /api/v1 API (API keys) and
through the MCP server (AI assistants). One module builds both, so the two can never drift apart.

Deliberately NOT the internal API's models: these are small, stable, read-only shapes that leave out
things an outside party shouldn't get by default (agent prompts and provider settings, session
internals, other people's credentials). Transcripts and recording links appear only on the single-call
detail, never in lists.
"""

import uuid
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.models.regression import RegressionRun
from app.models.scheduled_call import ScheduledCall
from app.services import contact_pii, retention_marker
from app.services.contact_label import contact_label

MAX_PAGE = 100


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


def clamp_limit(limit: int, maximum: int = MAX_PAGE) -> int:
    return max(1, min(int(limit), maximum))


# ------------------------------------------------------------------------------------------ calls


def call_summary(call: Call, agent: Agent | None, contact: Contact | None) -> dict:
    return {
        "id": str(call.id),
        "direction": call.direction,
        "disposition": call.disposition,
        "startedAt": _iso(call.started_at),
        "endedAt": _iso(call.ended_at),
        "durationSec": call.duration_sec,
        "agentId": str(agent.id) if agent else None,
        "agentName": agent.name if agent else None,
        "contactId": str(contact.id) if contact else None,
        "contactName": contact_label(contact, contact_pii.plain_name(contact) if contact else None, call.ad_hoc_caller_name, call.ad_hoc_caller_phone),
        "contactPhone": contact_pii.plain_phone(contact) if contact else call.ad_hoc_caller_phone,
        "breachTags": list(call.breach_tags or []),
        "extractedData": retention_marker.visible(call.extracted_data),
        "hasRecording": retention_marker.has_recording(call.recording_url),
        "hasTranscript": call.transcript is not None and not retention_marker.is_marker(call.transcript),
    }


def _call_query():
    return (
        select(Call, Agent, Contact)
        .outerjoin(Agent, Call.agent_id == Agent.id)
        .outerjoin(Contact, Call.contact_id == Contact.id)
    )


def list_calls(
    db: Session,
    *,
    limit: int = 25,
    offset: int = 0,
    direction: str | None = None,
    disposition: str | None = None,
    agent_id: uuid.UUID | None = None,
    since: datetime | None = None,
    breached_only: bool = False,
    tag: str | None = None,
) -> tuple[list[dict], int]:
    conditions = []
    if direction:
        conditions.append(Call.direction == direction)
    if disposition:
        conditions.append(Call.disposition == disposition)
    if agent_id:
        conditions.append(Call.agent_id == agent_id)
    if since:
        conditions.append(Call.started_at >= since)
    if breached_only or tag:
        conditions.append(func.cardinality(Call.breach_tags) > 0)
    if tag:
        conditions.append(Call.breach_tags.contains([tag]))

    total = db.scalar(select(func.count()).select_from(Call).where(*conditions)) or 0
    rows = db.execute(
        _call_query().where(*conditions).order_by(Call.started_at.desc()).limit(clamp_limit(limit)).offset(max(0, offset))
    ).all()
    return [call_summary(c, a, ct) for c, a, ct in rows], total


def get_call(db: Session, call_id: uuid.UUID, *, include_transcript: bool = True, include_recording: bool = False) -> dict | None:
    row = db.execute(_call_query().where(Call.id == call_id)).first()
    if row is None:
        return None
    call, agent, contact = row
    out = call_summary(call, agent, contact)
    out["evaluation"] = retention_marker.visible(call.evaluation_result)
    if include_transcript:
        out["transcript"] = retention_marker.visible_transcript(call.transcript)
    if include_recording and retention_marker.has_recording(call.recording_url):
        from app.services.s3_storage import presigned_recording_url

        out["recordingUrl"] = presigned_recording_url(call.recording_url, storage=call.recording_storage, tenant_id=call.tenant_id)  # short-lived presigned link, or None
    return out


def get_queued_call(db: Session, scheduled_call_id: uuid.UUID) -> dict | None:
    """A call that was queued (no free slot / outside calling hours) has no Call row until it is dialled. This lets the
    `scheduledCallId` from POST /api/v1/calls be looked up: once it has been dialled, `callId` points at the real call."""
    s = db.get(ScheduledCall, scheduled_call_id)
    if s is None:
        return None
    return {
        "id": str(s.id),
        "disposition": "queued" if s.status == "pending" else s.status,  # pending | placed | failed | cancelled
        "scheduledCallStatus": s.status,
        "callId": str(s.call_id) if s.call_id else None,
        "scheduledAt": _iso(s.scheduled_at),
        "error": s.error,
    }


# -------------------------------------------------------------------------------------- contacts


def contact_out(c: Contact) -> dict:
    return {
        "id": str(c.id),
        "name": c.name,
        "phone": c.phone,
        "email": c.email,
        "tags": list(c.tags or []),
        "source": c.source,
        "client": c.client,
        "dndStatus": c.dnd_status,
        "consentStatus": c.consent_status,
        "createdAt": _iso(c.created_at),
    }


def list_contacts(db: Session, *, limit: int = 25, offset: int = 0, search: str | None = None) -> tuple[list[dict], int]:
    conditions = [Contact.deleted_at.is_(None)]
    if search and search.strip():
        like = f"%{search.strip()}%"
        conditions.append(or_(Contact.name.ilike(like), Contact.phone.ilike(like), Contact.email.ilike(like)))
    total = db.scalar(select(func.count()).select_from(Contact).where(*conditions)) or 0
    rows = db.scalars(
        select(Contact).where(*conditions).order_by(Contact.created_at.desc()).limit(clamp_limit(limit)).offset(max(0, offset))
    ).all()
    return [contact_out(c) for c in rows], total


def get_contact(db: Session, contact_id: uuid.UUID) -> dict | None:
    c = db.get(Contact, contact_id)
    return contact_out(c) if c and c.deleted_at is None else None


# ---------------------------------------------------------------------------------------- agents


def agent_out(a: Agent) -> dict:
    """Identity and status only — never the system prompt, tools, voices or provider settings."""
    return {
        "id": str(a.id),
        "name": a.name,
        "type": a.type,
        "status": a.status,
        "client": a.client,
        "industry": a.industry,
        "languages": list(a.languages or []),
        "primaryLanguage": a.primary_language,
        "realtimeEngine": a.realtime_engine,
        "createdAt": _iso(a.created_at),
        "updatedAt": _iso(a.updated_at),
    }


def list_agents(db: Session, *, status: str | None = None, limit: int = 50, offset: int = 0) -> tuple[list[dict], int]:
    conditions = [Agent.deleted_at.is_(None)]
    if status:
        conditions.append(Agent.status == status)
    total = db.scalar(select(func.count()).select_from(Agent).where(*conditions)) or 0
    rows = db.scalars(
        select(Agent).where(*conditions).order_by(Agent.updated_at.desc()).limit(clamp_limit(limit)).offset(max(0, offset))
    ).all()
    return [agent_out(a) for a in rows], total


def get_agent(db: Session, agent_id: uuid.UUID) -> dict | None:
    a = db.get(Agent, agent_id)
    return agent_out(a) if a and a.deleted_at is None else None


def list_regression_runs(db: Session, *, agent_id: uuid.UUID | None = None, limit: int = 10) -> list[dict]:
    stmt = select(RegressionRun, Agent.name).outerjoin(Agent, RegressionRun.agent_id == Agent.id)
    if agent_id:
        stmt = stmt.where(RegressionRun.agent_id == agent_id)
    rows = db.execute(stmt.order_by(RegressionRun.created_at.desc()).limit(clamp_limit(limit, 50))).all()
    return [
        {
            "id": str(r.id),
            "agentId": str(r.agent_id),
            "agentName": name,
            "versionTested": r.version_tested,
            "triggeredBy": r.triggered_by,
            "passCount": r.pass_count,
            "failCount": r.fail_count,
            "createdAt": _iso(r.created_at),
        }
        for r, name in rows
    ]


# ------------------------------------------------------------------------------ scheduled calls


def list_scheduled_calls(db: Session, *, status: str | None = None, limit: int = 20) -> list[dict]:
    stmt = select(ScheduledCall, Agent.name).outerjoin(Agent, ScheduledCall.agent_id == Agent.id)
    if status:
        stmt = stmt.where(ScheduledCall.status == status)
    rows = db.execute(stmt.order_by(ScheduledCall.scheduled_at.desc()).limit(clamp_limit(limit, 50))).all()
    return [
        {
            "id": str(s.id),
            "status": s.status,
            "scheduledAt": _iso(s.scheduled_at),
            "phone": s.phone,
            "callerName": s.caller_name,
            "agentId": str(s.agent_id) if s.agent_id else None,
            "agentName": name,
            "error": s.error,
        }
        for s, name in rows
    ]
