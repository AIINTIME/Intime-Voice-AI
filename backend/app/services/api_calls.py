"""POST /api/v1/calls: start ONE outbound call to ONE number with a chosen agent, for outside systems such as n8n.

Rules, in order: the number must be E.164 -> the context fields must be valid -> the agent must exist and be Active ->
the agent must have an outbound number (Telephony -> Agent Mapping) -> the number must not be Do-Not-Disturb ->
(dryRun stops here and places nothing) -> the Idempotency-Key is claimed -> the call is dialled, or queued when no
slot is free / the agent is outside its calling hours (see app/routers/scheduled_calls.py::dial_or_queue).

Idempotency-Key (required): the same key with the same body returns the first answer and never calls twice; the same key
with a different body is refused. The key row is written BEFORE dialling, and the database's unique constraint is what
stops two parallel retries from both calling. A dial that fails (LiveKit error) releases the key so a retry can try again.
"""

import hashlib
import json
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.api_idempotency import ApiIdempotencyKey
from app.models.api_key import ApiKey
from app.routers.scheduled_calls import dial_or_queue
from app.services.call_context import clean_custom_fields, sanitize_value
from app.services.call_guard import reap_stale_active_call
from app.services.campaign_csv import is_dnd_flagged
from app.services.livekit_inbound import resolve_outbound_caller_number

logger = logging.getLogger("api_calls")

E164_RE = re.compile(r"^\+[1-9]\d{7,14}$")
IDEM_RE = re.compile(r"^[A-Za-z0-9_.:\-]{8,128}$")
IDEM_TTL = timedelta(hours=24)
PROCESSING_STALE = timedelta(minutes=2)

NO_OUTBOUND_NUMBER = (
    "This agent has no outbound phone number assigned. Add one under Telephony → Agent Mapping before placing outbound calls."
)


def normalize_e164(raw: str) -> str:
    """'+91 98765-43210' -> '+919876543210'. Raises ValueError unless the result is + and 8 to 15 digits."""
    cleaned = re.sub(r"[\s\-().]", "", raw or "")
    if not E164_RE.match(cleaned):
        raise ValueError("'to' must be a full international number such as +919876543210 (+ then 8 to 15 digits).")
    return cleaned


def _fail(status: int, detail: str, headers: dict | None = None) -> HTTPException:
    return HTTPException(status_code=status, detail=detail, headers=headers)


def _request_hash(payload: dict) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def _claim(db: Session, api_key_id: uuid.UUID, idem_key: str, request_hash: str) -> tuple[ApiIdempotencyKey | None, ApiIdempotencyKey | None]:
    """Returns (our_new_row, None) when this request now owns the key, or (None, existing_row) when the key was already used."""
    db.execute(
        delete(ApiIdempotencyKey).where(
            ApiIdempotencyKey.api_key_id == api_key_id,
            ApiIdempotencyKey.idem_key == idem_key,
            ApiIdempotencyKey.created_at < datetime.now(timezone.utc) - IDEM_TTL,
        )
    )
    row = ApiIdempotencyKey(api_key_id=api_key_id, idem_key=idem_key, request_hash=request_hash)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(ApiIdempotencyKey).where(ApiIdempotencyKey.api_key_id == api_key_id, ApiIdempotencyKey.idem_key == idem_key)
        )
        return None, existing
    return row, None


def _finish(db: Session, row: ApiIdempotencyKey, status_code: int, body: dict) -> None:
    row.status_code = status_code
    row.response = body
    db.commit()


def _release(db: Session, row: ApiIdempotencyKey) -> None:
    db.delete(row)
    db.commit()


def start_call(
    db: Session,
    *,
    api_key: ApiKey,
    idempotency_key: str | None,
    agent_id: uuid.UUID,
    to: str,
    name: str | None,
    email: str | None,
    context: dict | None,
    dry_run: bool,
) -> tuple[int, dict, bool]:
    """Returns (http_status, json_body, replayed). Raises HTTPException for every refusal."""
    if not dry_run:
        if not idempotency_key:
            raise _fail(
                400,
                "The Idempotency-Key header is required. Send a unique value per call you intend to make, for example "
                "'lead-123', so a retry can never call the same person twice.",
            )
        if not IDEM_RE.match(idempotency_key):
            raise _fail(400, "Idempotency-Key must be 8 to 128 characters: letters, digits and _ . : -")

    try:
        phone = normalize_e164(to)
    except ValueError as e:
        raise _fail(422, str(e))
    try:
        fields = clean_custom_fields(context, strict=True)
    except ValueError as e:
        raise _fail(422, str(e))
    caller_name = sanitize_value(name) or fields.get("name") or None
    clean_email = sanitize_value(email) or None

    agent = db.get(Agent, agent_id)
    if agent is None or agent.deleted_at is not None:
        raise _fail(404, "Agent not found.")
    if agent.status != "active":
        raise _fail(409, f"This agent is not Active (status: {agent.status}). Activate it in Agent Studio first.")

    from_number = resolve_outbound_caller_number(db, agent_id, phone)
    if from_number is None:
        raise _fail(400, NO_OUTBOUND_NUMBER)

    if is_dnd_flagged(db, phone):
        raise _fail(409, "This number is marked Do Not Disturb, so no call was placed.")

    would_dial = {"agentId": str(agent_id), "agentName": agent.name, "to": phone, "fromNumber": from_number, "name": caller_name, "context": fields}
    if dry_run:
        return 200, {"dryRun": True, "status": "validated", "wouldDial": would_dial}, False

    request_hash = _request_hash({"agentId": str(agent_id), "to": phone, "name": caller_name, "email": clean_email, "context": fields})
    row, existing = _claim(db, api_key.id, idempotency_key, request_hash)
    if existing is not None:
        if existing.request_hash != request_hash:
            raise _fail(422, "This Idempotency-Key was already used with a different request. Use a new key for a new call.")
        if existing.response is not None and existing.status_code is not None:
            return existing.status_code, existing.response, True
        age = datetime.now(timezone.utc) - existing.created_at.replace(tzinfo=existing.created_at.tzinfo or timezone.utc)
        hint = "still being processed" if age < PROCESSING_STALE else "was interrupted before an answer was stored"
        raise _fail(
            409,
            f"A request with this Idempotency-Key {hint}. Check GET /api/v1/calls before retrying, "
            "and use a new key only if no call was placed.",
            headers={"Retry-After": "5"},
        )

    reap_stale_active_call(db)
    ctx = {"email": clean_email, "custom": fields} if (clean_email or fields) else None
    result, _ = dial_or_queue(
        db,
        agent_id=agent_id,
        from_number=from_number,
        phone=phone,
        contact_id=None,
        caller_name=caller_name,
        immediate=True,
        scheduled_at=None,
        dialed_this_request=0,
        context=ctx,
    )

    if result.status == "failed":
        _release(db, row)  # nothing was dialled, so a retry with the same key may try again
        raise _fail(502, f"The call could not be placed: {result.error or 'unknown error'}")

    if result.status == "placed":
        body = {"status": "placed", "callId": str(result.call_id), "agentId": str(agent_id), "to": phone}
    else:  # queued: no free slot, or outside the agent's calling hours; the scheduler dials it automatically
        body = {
            "status": "queued",
            "scheduledCallId": str(result.scheduled_call_id),
            "agentId": str(agent_id),
            "to": phone,
            "message": result.error or "Queued. It will be dialled automatically shortly.",
        }
    _finish(db, row, 202, body)
    logger.info("API_CALL key=%s agent=%s status=%s", api_key.id, agent_id, body["status"])
    return 202, body, False
