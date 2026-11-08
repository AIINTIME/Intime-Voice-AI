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
from app.routers.agents import build_test_call_token
from app.routers.outbound import trigger_outbound_call
from app.schemas.agent_version import TestCallTokenResponse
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


# ---------------------------------------------------------------------------------------------
# Landing-page carousel: "Play" on an agent card starts a live browser voice session with that
# agent — the same pipeline as Agent Studio > Test Agent > Voice (app/routers/agents.py::
# build_test_call_token), but public, so visitors may only pick from this fixed list. Each session
# costs STT/LLM/TTS minutes, hence the per-IP limit, a global cap on sessions started recently, and
# a short token lifetime.
# ---------------------------------------------------------------------------------------------

# slug (sent by the landing page) -> the agent's exact name in Agent Studio.
DEMO_VOICE_AGENTS: dict[str, str] = {
    "citizen-helpline": "Jan Sahay",
    "sahosh": "Sahosh",
    "hotel-receptionist": "Hotel Receptionist",
    "admissions": "Admission Advisor",
    "order-tracking": "Order Tracking Agent",
    "real-estate": "Real Estate Agent",
}

VOICE_SESSION_SECONDS = 180  # the landing popup ends the call after this
VOICE_TOKEN_TTL_SECONDS = 300  # longer than the call, so a brief reconnect still works
_VOICE_IP_LIMITS = [(6, 60 * 60)]
_VOICE_GLOBAL_MAX_RECENT = 12  # sessions started in the last VOICE_TOKEN_TTL_SECONDS across all visitors


def check_voice_limits(ip: str, now: float | None = None) -> str | None:
    """User-facing rejection message if this visitor/site is over its demo-voice allowance, else
    records the session and returns None."""
    now = time.time() if now is None else now
    with _hits_lock:
        if _rate_limited(f"voice-ip:{ip}", _VOICE_IP_LIMITS, now):
            return "You've reached the demo limit for now. Please try again later."
        recent = _hits.get("voice-all", [])
        if sum(1 for t in recent if now - t < VOICE_TOKEN_TTL_SECONDS) >= _VOICE_GLOBAL_MAX_RECENT:
            return "Our demo agents are busy right now. Please try again in a minute."
        _record(f"voice-ip:{ip}", now)
        _record("voice-all", now)
    return None


# Extra spellings of an agent name that are also accepted (agent names are typed by hand in Agent Studio).
_NAME_ALIASES: dict[str, list[str]] = {"admissions": ["Admission Advisior", "Admissions Agent"]}


def _resolve_voice_agent_id(slug: str) -> uuid.UUID | None:
    names = [DEMO_VOICE_AGENTS[slug], *_NAME_ALIASES.get(slug, [])]
    db = SessionLocal()
    try:
        pinned = settings.demo_voice_agent_ids.get(slug)
        if pinned:
            try:
                agent = db.get(Agent, uuid.UUID(pinned))
            except ValueError:
                agent = None
            if agent is not None and agent.deleted_at is None and agent.status == "active":
                return agent.id
        agent = db.scalars(
            select(Agent).where(Agent.name.in_(names), Agent.deleted_at.is_(None), Agent.status == "active")
        ).first()
        return agent.id if agent else None
    finally:
        db.close()


@router.post("/demo-voice/{slug}/token", response_model=TestCallTokenResponse)
async def create_demo_voice_token(slug: str, request: Request):
    if slug not in DEMO_VOICE_AGENTS:
        raise HTTPException(status_code=404, detail="Unknown demo agent.")

    import asyncio

    agent_id = await asyncio.to_thread(_resolve_voice_agent_id, slug)
    if agent_id is None:
        logger.error("Voice demo %r requested but agent %r is missing or not active", slug, DEMO_VOICE_AGENTS[slug])
        raise HTTPException(status_code=503, detail="This demo agent isn't available right now.")

    rejection = check_voice_limits(_client_ip(request))
    if rejection:
        raise HTTPException(status_code=429, detail=rejection)

    try:
        return await build_test_call_token(agent_id, empty_timeout=30, ttl_seconds=VOICE_TOKEN_TTL_SECONDS)
    except HTTPException:
        raise
    except Exception as e:  # LiveKit unreachable / not configured
        logger.warning("Voice demo %r token failed: %s", slug, e)
        raise HTTPException(status_code=503, detail="We couldn't start the demo right now. Please try again later.") from e
