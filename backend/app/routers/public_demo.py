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

import asyncio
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
from app.services.api_keys import CallCaller
from app.services.dial_codes import COUNTRY_NAMES, DIAL_CODES, country_of_number
from app.services.livekit_inbound import outbound_numbers_for_agent

logger = logging.getLogger("public_demo")

router = APIRouter(prefix="/api/public", tags=["public-demo"])

INDIA_ONLY_MESSAGE = "Only Indian numbers are allowed as of now. International numbers are coming soon."
UNSUPPORTED_COUNTRY_MESSAGE = "We can't call numbers in that country yet. Please pick a country from the list."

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


class DemoCountryOut(CamelModel):
    iso: str
    name: str


_E164 = re.compile(r"^\+[1-9]\d{6,14}$")
_COUNTRY_CACHE_SECONDS = 60
_country_cache: tuple[float, list[tuple[str, str]]] | None = None


def _hero_agent_numbers() -> list[str]:
    """Enabled numbers mapped as outbound to the hero agent (AGENT_FOR_HERO_PAGE): the numbers a demo call can really come from."""
    agent_id = _resolve_demo_agent_id()
    if agent_id is None:
        return []
    db = SessionLocal()
    try:
        return outbound_numbers_for_agent(db, agent_id)
    finally:
        db.close()


async def supported_countries(now: float | None = None) -> list[tuple[str, str]]:
    """(ISO, name) of the countries the landing hero's phone box offers: the UNIQUE countries of the numbers mapped as outbound
    to the hero agent, so a visitor can only pick a country the agent can really call from. Numbers that are owned but not
    mapped to that agent do not count. Cached for a minute (a newly mapped number shows up quickly); with no mapped number
    India (the launch market) is offered so the box never ends up empty."""
    global _country_cache
    now = time.time() if now is None else now
    if _country_cache and now - _country_cache[0] < _COUNTRY_CACHE_SECONDS:
        return _country_cache[1]
    numbers = await asyncio.to_thread(_hero_agent_numbers)
    isos = {iso for iso in (country_of_number(n) for n in numbers) if iso}
    countries = sorted(((iso, COUNTRY_NAMES.get(iso, iso)) for iso in isos), key=lambda kv: kv[1]) or [("IN", "India")]
    _country_cache = (now, countries)
    return countries


def normalize_demo_number(raw: str, supported_isos: set[str]) -> str | None:
    """E.164 number if it belongs to a supported country, else None. A bare 10-digit / 91-prefixed Indian mobile is
    still accepted (the landing box defaults to India); anything else must carry its own +country code."""
    indian = normalize_indian_number(raw)
    if indian is not None:
        return indian if "IN" in supported_isos else None
    cleaned = re.sub(r"[\s\-().]", "", raw or "")
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]
    if not _E164.fullmatch(cleaned):
        return None
    digits = cleaned[1:]
    if any(digits.startswith(DIAL_CODES[iso]) for iso in supported_isos if iso in DIAL_CODES):
        return cleaned
    return None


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


def _active_agent_by_id_or_name(db, value: str) -> Agent | None:
    """An agent that is not deleted, found by id (UUID) or by exact name."""
    try:
        agent = db.get(Agent, uuid.UUID(value))
    except ValueError:
        agent = db.scalars(select(Agent).where(Agent.name == value, Agent.deleted_at.is_(None))).first()
    return agent if agent is not None and agent.deleted_at is None else None


def _resolve_demo_agent_id() -> uuid.UUID | None:
    """The agent behind the hero's "Talk with Ola" and "Get a Call from Ola": AGENT_FOR_HERO_PAGE (agent id or exact name), else the
    older DEMO_AGENT_ID, else DEMO_AGENT_NAME / the names the Hi&Hello sales agent is known by in Agent Studio."""
    db = SessionLocal()
    try:
        if settings.agent_for_hero_page and settings.agent_for_hero_page.strip():
            agent = _active_agent_by_id_or_name(db, settings.agent_for_hero_page.strip())
            if agent is not None:
                return agent.id
            logger.error("AGENT_FOR_HERO_PAGE=%r matches no agent; falling back to DEMO_AGENT_*", settings.agent_for_hero_page)
        if settings.demo_agent_id:
            try:
                agent = db.get(Agent, uuid.UUID(settings.demo_agent_id))
            except ValueError:
                agent = None
            if agent is not None and agent.deleted_at is None:
                return agent.id
        # DEMO_AGENT_NAME first, then the names the Hi&Hello sales agent is known by in Agent Studio.
        for name in dict.fromkeys([settings.demo_agent_name, "LIVE-Hi&HelloSales", "Hi&HelloSales Agent"]):
            agent = db.scalars(select(Agent).where(Agent.name == name, Agent.deleted_at.is_(None))).first()
            if agent:
                return agent.id
        return None
    finally:
        db.close()


def _agent_tenant_id(agent_id: uuid.UUID) -> uuid.UUID | None:
    """The tenant that owns the demo agent. The public demo has no login, so its call is placed as a caller inside that tenant
    (the call row, the number lookup and the calling-window check all stay in it)."""
    db = SessionLocal()
    try:
        agent = db.get(Agent, agent_id)
        return agent.tenant_id if agent is not None else None
    finally:
        db.close()


@router.get("/demo-countries", response_model=list[DemoCountryOut])
async def list_demo_countries():
    """Countries the landing hero's phone box offers: the unique countries of the numbers mapped to the hero agent."""
    return [DemoCountryOut(iso=iso, name=name) for iso, name in await supported_countries()]


@router.post("/demo-call", response_model=DemoCallResponse)
async def place_demo_call(payload: DemoCallRequest, request: Request):
    supported = {iso for iso, _ in await supported_countries()}
    number = normalize_demo_number(payload.mobile_number, supported)
    if number is None:
        raise HTTPException(status_code=400, detail=UNSUPPORTED_COUNTRY_MESSAGE)

    rejection = check_and_record(number, _client_ip(request))
    if rejection:
        raise HTTPException(status_code=429, detail=rejection)

    agent_id = await asyncio.to_thread(_resolve_demo_agent_id)
    if agent_id is None:
        logger.error("Demo call requested but the hero agent (AGENT_FOR_HERO_PAGE / DEMO_AGENT_*) was not found")
        raise HTTPException(status_code=503, detail="The demo agent is not available right now.")

    tenant_id = await asyncio.to_thread(_agent_tenant_id, agent_id)
    if tenant_id is None:
        logger.error("Demo call requested but the demo agent %s has no tenant or was deleted", agent_id)
        raise HTTPException(status_code=503, detail="The demo agent is not available right now.")

    try:
        # trigger_outbound_call is a route whose `caller` normally comes from the login token or an API key. This public route has
        # neither, so it passes the caller itself: no user, the demo agent's own tenant (the same shape an API key has).
        # Leaving `caller` out made the function read the FastAPI `Depends` placeholder and fail with a 500 (2026-11-23).
        await trigger_outbound_call(PlaceCallRequest(to=number, agent_id=str(agent_id)), caller=CallCaller(tenant_id=tenant_id))
    except HTTPException as e:
        if e.status_code == 409:
            raise HTTPException(
                status_code=409, detail="The agent is busy on another call. Please try again in a minute."
            ) from e
        # Real reason (no mapped number, outside working hours, provider failure) stays in the logs;
        # the visitor gets a generic message.
        logger.warning("Demo call to %s failed: %s", number[:6] + "****", e.detail)
        raise HTTPException(status_code=503, detail="We couldn't place the call right now. Please try again later.") from e
    except Exception as e:
        # Anything unexpected must still give the visitor the friendly message (not a bare 500) and leave a traceback in the log.
        logger.exception("Demo call to %s failed unexpectedly", number[:6] + "****")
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

# The hero's "Talk with Ola" button: the same agent that makes the "Get a Call from Ola" calls (AGENT_FOR_HERO_PAGE, else the older
# DEMO_AGENT_ID / DEMO_AGENT_NAME, i.e. the LIVE-Hi&HelloSales agent), here as a browser voice session.
OLA_SLUG = "ola"

# The browser voice demos (Talk with Ola and every carousel "Try Live") have NO visitor limits: no per-IP or global rate limit and no
# call-length cap (removed on request). Only "Get a Call from Ola" (POST /demo-call, a real phone call) keeps its per-number and
# per-IP limits above. A room still closes 30 s after the visitor leaves (empty_timeout), so closing the tab ends the session.
VOICE_TOKEN_TTL_SECONDS = 3600  # long enough for a long call to reconnect


# Landing-page "Try Our Ready-to-Use Live Voice Agents" carousel (Popular / By Industry / By Language): card slug -> the agent's
# exact name in Agent Studio. Several cards may share one agent (Odia and Nepali both use the Agriculture & Citizen Services Advisor).
DEMO_VOICE_AGENTS.update({
    # Popular
    "popular-personal-assistant": "Personal AI Assistant",
    "popular-interviewer": "AI Interviewer",
    "popular-order-taking": "AI Order Taking Executive",
    "popular-sales": "AI Sales Executive",
    "popular-womens-safety": "Sahosh",
    "popular-receptionist": "AI Receptionist",
    # By Industry
    "industry-healthcare": "Patient Care Coordinator",
    "industry-hospitality": "Reservations & Guest Experience Agent",
    "industry-real-estate": "Real Estate Agent",
    "industry-cars": "T4-AUT-01-Car Showroom & Service Advisor",
    "industry-government": "Citizen Services Assistant",
    "industry-banking": "Customer Service & Repayment Advisor",
    "industry-agriculture": "Agriculture & Citizen Services Advisor",
    # By Language
    "language-bengali": "AI Order Taking Executive",
    "language-arabic": "Dubai Holiday Concierge",
    "language-bhojpuri": "Local Commerce Executive",
    "language-thai": "Hotel & Guest Relations Executive",
    "language-odia": "Agriculture & Citizen Services Advisor",
    "language-nepali": "Tourism & Travel Assistant",
})

# Extra spellings of an agent name that are also accepted (agent names are typed by hand in Agent Studio).
_NAME_ALIASES: dict[str, list[str]] = {
    "admissions": ["Admission Advisior", "Admissions Agent"],
}


def normalize_agent_name(name: str) -> str:
    """Names typed by hand differ in invisible ways: case, doubled / trailing / non-breaking spaces, curly quotes, "&amp;"."""
    s = (name or "").replace(" ", " ").replace("’", "'").replace("‘", "'").replace("&amp;", "&")
    return re.sub(r"\s+", " ", s).strip().casefold()


def match_agent_name(wanted: list[str], agents) -> "Agent | None":
    """The agent whose name equals one of `wanted` (exact first, then ignoring the invisible differences above)."""
    agents = list(agents)
    for a in agents:
        if a.name in wanted:
            return a
    keys = {normalize_agent_name(w) for w in wanted}
    return next((a for a in agents if normalize_agent_name(a.name) in keys), None)


def _resolve_voice_agent_id(slug: str) -> uuid.UUID | None:
    if slug == OLA_SLUG:
        return _resolve_demo_agent_id()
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
        active = list(db.scalars(select(Agent).where(Agent.deleted_at.is_(None), Agent.status == "active")))
        agent = match_agent_name(names, active)
        if agent is None:
            import difflib

            close = difflib.get_close_matches(names[0], [a.name for a in active], n=5, cutoff=0.4)
            logger.error("Voice demo %r: no active agent named %r. Closest active names: %r", slug, names, close)
        return agent.id if agent else None
    finally:
        db.close()


@router.post("/demo-voice/{slug}/token", response_model=TestCallTokenResponse)
async def create_demo_voice_token(slug: str, request: Request):
    if slug != OLA_SLUG and slug not in DEMO_VOICE_AGENTS:
        raise HTTPException(status_code=404, detail="Unknown demo agent.")

    agent_id = await asyncio.to_thread(_resolve_voice_agent_id, slug)
    if agent_id is None:
        logger.error(
            "Voice demo %r requested but agent %r is missing or not active",
            slug, settings.demo_agent_name if slug == OLA_SLUG else DEMO_VOICE_AGENTS[slug],
        )
        raise HTTPException(status_code=503, detail="This demo agent isn't available right now.")

    try:
        return await build_test_call_token(agent_id, empty_timeout=30, ttl_seconds=VOICE_TOKEN_TTL_SECONDS)
    except HTTPException:
        raise
    except Exception as e:  # LiveKit unreachable / not configured
        logger.warning("Voice demo %r token failed: %s", slug, e)
        raise HTTPException(status_code=503, detail="We couldn't start the demo right now. Please try again later.") from e
