"""Public landing-page "Talk with Ola" demo call.

A visitor types their phone number into the hero box on the marketing page and the Hi&HelloSales
Agent (whose persona is Ola) calls them. Only Indian (+91) numbers are allowed for now — Vobiz is the only provider with
a mapped number; international (Twilio) numbers are "coming soon". The agent is fixed server-side
(visitors can never choose one), and the call itself goes through the exact same code path as the
dashboard's outbound calls (outbound.trigger_outbound_call), so the agent's mapped Vobiz number,
working-hours rule and Call History row all behave normally.

This endpoint is public and dials real phones (costs money), so it is rate limited per phone
number and per client IP.
"""

import logging
import re
import threading
import time
import uuid

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.routers.outbound import trigger_outbound_call
from app.schemas.base import CamelModel
from app.schemas.telephony import PlaceCallRequest

logger = logging.getLogger("public_demo")

router = APIRouter(prefix="/api/public", tags=["public-demo"])

INDIA_ONLY_MESSAGE = "Only Indian numbers are allowed as of now. International numbers are coming soon."

# +91 followed by a 10-digit Indian mobile number (starts with 6-9).
_INDIA_MOBILE = re.compile(r"^\+91[6-9]\d{9}$")

# (max calls, window seconds) — checked per phone number and per client IP.
_NUMBER_LIMITS = [(1, 10 * 60), (3, 24 * 60 * 60)]
_IP_LIMITS = [(5, 60 * 60)]

_hits: dict[str, list[float]] = {}
_hits_lock = threading.Lock()


class DemoCallRequest(CamelModel):
    mobile_number: str


class DemoCallResponse(CamelModel):
    message: str


def normalize_indian_number(raw: str) -> str | None:
    """Returns the number in E.164 (+91XXXXXXXXXX) if it is a valid Indian mobile, else None.
    Tolerates spaces, dashes, brackets and a bare 10-digit / 91-prefixed form."""
    cleaned = re.sub(r"[\s\-().]", "", raw or "")
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]
    if re.fullmatch(r"[6-9]\d{9}", cleaned):
        cleaned = "+91" + cleaned
    elif re.fullmatch(r"91[6-9]\d{9}", cleaned):
        cleaned = "+" + cleaned
    return cleaned if _INDIA_MOBILE.fullmatch(cleaned) else None


def _rate_limited(key: str, limits: list[tuple[int, int]], now: float) -> bool:
    """True if `key` has already used up any of its (max, window) allowances. Does not record."""
    hits = _hits.get(key, [])
    return any(sum(1 for t in hits if now - t < window) >= maximum for maximum, window in limits)


def _record(key: str, now: float) -> None:
    longest = max(w for _, w in _NUMBER_LIMITS + _IP_LIMITS)
    kept = [t for t in _hits.get(key, []) if now - t < longest]
    kept.append(now)
    _hits[key] = kept


def check_and_record(number: str, ip: str, now: float | None = None) -> str | None:
    """Returns a user-facing error message if the request must be rejected, else records it and
    returns None."""
    now = time.time() if now is None else now
    with _hits_lock:
        if _rate_limited(f"num:{number}", _NUMBER_LIMITS, now):
            return "A demo call to this number was requested recently. Please try again later."
        if _rate_limited(f"ip:{ip}", _IP_LIMITS, now):
            return "Too many demo requests. Please try again later."
        _record(f"num:{number}", now)
        _record(f"ip:{ip}", now)
    return None


def _client_ip(request: Request) -> str:
    # nginx terminates TLS in front of the backend; the real client is the first X-Forwarded-For hop.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _resolve_demo_agent_id() -> uuid.UUID | None:
    db = SessionLocal()
    try:
        if settings.demo_agent_id:
            try:
                agent = db.get(Agent, uuid.UUID(settings.demo_agent_id))
            except ValueError:
                agent = None
            if agent is not None and agent.deleted_at is None:
                return agent.id
        agent = db.scalars(
            select(Agent).where(Agent.name == settings.demo_agent_name, Agent.deleted_at.is_(None))
        ).first()
        return agent.id if agent else None
    finally:
        db.close()


@router.post("/demo-call", response_model=DemoCallResponse)
async def place_demo_call(payload: DemoCallRequest, request: Request):
    number = normalize_indian_number(payload.mobile_number)
    if number is None:
        raise HTTPException(status_code=400, detail=INDIA_ONLY_MESSAGE)

    rejection = check_and_record(number, _client_ip(request))
    if rejection:
        raise HTTPException(status_code=429, detail=rejection)

    import asyncio

    agent_id = await asyncio.to_thread(_resolve_demo_agent_id)
    if agent_id is None:
        logger.error("Demo call requested but demo agent %r was not found", settings.demo_agent_name)
        raise HTTPException(status_code=503, detail="The demo agent is not available right now.")

    try:
        await trigger_outbound_call(PlaceCallRequest(to=number, agent_id=str(agent_id)))
    except HTTPException as e:
        if e.status_code == 409:
            raise HTTPException(
                status_code=409, detail="The agent is busy on another call. Please try again in a minute."
            ) from e
        # Real reason (no mapped number, outside working hours, provider failure) stays in the logs;
        # the visitor gets a generic message.
        logger.warning("Demo call to %s failed: %s", number[:6] + "****", e.detail)
        raise HTTPException(status_code=503, detail="We couldn't place the call right now. Please try again later.") from e

    return DemoCallResponse(message="Calling you now. Please pick up your phone.")
