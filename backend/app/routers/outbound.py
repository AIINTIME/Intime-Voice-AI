import asyncio
import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.user import User
from app.schemas.telephony import PlaceCallRequest, PlaceCallResponse
from app.services import dial_gateway, livekit_dispatch
from app.services.api_keys import CallCaller, require_call_access
from app.services.integration_events import emit_call_ended
from app.services.call_guard import (
    describe_outbound_window,
    reap_stale_active_call,
    reserve_call_slot,
    within_outbound_window,
)
from app.services.livekit_inbound import resolve_outbound_caller_number, resolve_outbound_trunk_id
from app.services.tenancy import NO_ACCESS, context_for_user, get_scoped
from app.tenant_guard import bind_session

logger = logging.getLogger("outbound")

# Route path kept exactly as it was under the old app/routers/telephony.py — this file only
# absorbed the still-needed outbound-call-placement endpoint out of that (now-deleted) file,
# which also held the removed custom engine's Vobiz webhook/WebSocket routes. Not renamed in
# this pass since an external system may call this URL directly.
router = APIRouter(prefix="/api/telephony/vobiz", tags=["telephony"])


def _session(caller: CallCaller) -> Session:
    """A database session tied to the caller's tenant (app/tenant_guard.py): everything it reads or creates stays in it."""
    db = SessionLocal()
    bind_session(db, caller.tenant_id, caller.user_id)
    return db


# A signed-in User needs Edit on one of these sub-pages to place a call through this route (placing a call is an action,
# so View is not enough). An API key is not a user: it acts in its own tenant, within its own scopes.
_CALL_PAGES = ("call_history.calls", "outbound_campaigns.main")


def _authorise_call(caller: CallCaller, agent_id: uuid.UUID | None) -> None:
    """403 unless the caller may place calls; 404 unless the agent (if any) is one they can see."""
    db = _session(caller)
    try:
        if caller.user_id is not None:
            user = db.get(User, caller.user_id)
            ctx = context_for_user(db, user)
            if not any(ctx.allows(page, "edit") for page in _CALL_PAGES):
                raise HTTPException(status_code=403, detail=NO_ACCESS)
            agent = get_scoped(db, Agent, agent_id, ctx) if agent_id else True
        else:
            agent = db.get(Agent, agent_id) if agent_id else True  # an API key: any agent of its own tenant
        if not agent:
            raise HTTPException(status_code=404, detail="Agent not found")
    finally:
        db.close()


def _mark_call_failed(caller: CallCaller, call_id: uuid.UUID, error: str) -> None:
    db = _session(caller)
    try:
        call = db.get(Call, call_id)
        if call:
            call.disposition = "failed"
            call.ended_at = datetime.now(timezone.utc)
            emit_call_ended(db, call)
            db.commit()
        logger.warning("[call=%s] LIVEKIT_REQUEST_FAILED: %s", call_id, error)
    finally:
        db.close()


def _resolve_outbound_caller_number(caller: CallCaller, agent_id: uuid.UUID | None, to_number: str | None = None) -> str | None:
    db = _session(caller)
    try:
        return resolve_outbound_caller_number(db, agent_id, to_number)
    finally:
        db.close()


def _resolve_outbound_trunk_id(caller: CallCaller, from_number: str | None) -> str | None:
    if not from_number:
        return None  # nothing to look up — keeps agent-less calls free of any DB round trip
    db = _session(caller)
    try:
        return resolve_outbound_trunk_id(db, from_number)
    finally:
        db.close()


def _check_outbound_window(caller: CallCaller, agent_id: uuid.UUID) -> tuple[bool, str | None]:
    """Whether this agent is allowed to dial right now, per its "Restrict Outbound Window"
    setting — returns (allowed, reason_if_not). A missing/deleted agent fails open (allowed),
    same as every other ambiguous case within_outbound_window itself already handles."""
    db = _session(caller)
    try:
        agent = db.get(Agent, agent_id)
        if agent is None:
            return True, None
        if within_outbound_window(agent):
            return True, None
        return False, describe_outbound_window(agent)
    finally:
        db.close()


def _authorise_dial(caller: CallCaller, to: str) -> dial_gateway.DialTicket:
    """Asks the dial gateway about this number. Raises dial_gateway.DialRefused when it must not be called."""
    db = _session(caller)
    try:
        return dial_gateway.authorize(db, tenant_id=caller.tenant_id, phone=to, origin="outbound_api")
    finally:
        db.close()


def _store_vobiz_call_uuid(caller: CallCaller, call_id: uuid.UUID, vobiz_call_uuid: str | None) -> None:
    if not vobiz_call_uuid:
        return
    db = _session(caller)
    try:
        call = db.get(Call, call_id)
        if call:
            call.vobiz_call_uuid = vobiz_call_uuid
            db.commit()
    finally:
        db.close()


def _reserve_and_create_call(caller: CallCaller, agent_id: uuid.UUID | None) -> uuid.UUID:
    """Sync DB work (advisory lock + Call row) — run off the event loop via asyncio.to_thread by
    the async route below. The Call row is created in the caller's tenant."""
    db = _session(caller)
    try:
        reap_stale_active_call(db)
        if not reserve_call_slot(db):
            raise HTTPException(status_code=409, detail="Another outbound call is currently active.")

        call = Call(
            contact_id=None,
            agent_id=agent_id,
            placed_by_user_id=caller.user_id,  # None for an API key: no person placed it
            direction="outbound",
            started_at=datetime.now(timezone.utc),
            disposition="in_progress",
        )
        db.add(call)
        db.commit()  # also releases reserve_call_slot's advisory lock
        db.refresh(call)
        logger.info("[call=%s] DB_COMMITTED_BEFORE_LIVEKIT", call.id)
        return call.id
    finally:
        db.close()


@router.post("/call", response_model=PlaceCallResponse)
async def trigger_outbound_call(payload: PlaceCallRequest, caller: CallCaller = Depends(require_call_access)):
    """Locked (2026-11-17): needs a logged-in user's token or an API key with `write:calls`; it used to be open to anyone.
    New integrations should use POST /api/v1/calls instead (queueing, Idempotency-Key, dryRun).

    Places a real outbound call via LiveKit's SIP dispatch (app/services/livekit_dispatch.py —
    the platform's only calling engine). Creates the Call row first so its id can be embedded in
    the LiveKit room name (`call-{call_id}`, see livekit_dispatch.py), which is how the dispatched
    worker job later recovers which Agent (if any) is attached to this specific call."""
    agent_id = uuid.UUID(payload.agent_id) if payload.agent_id else None
    # Who may call, and with which agent: a User needs the Call History page and an agent they can see; an API key acts
    # inside its own tenant. Everything below runs in sessions tied to that tenant.
    await asyncio.to_thread(_authorise_call, caller, agent_id)

    # Enforced going forward (2026-09-29): an agent must have a real Telephony "Agent Mapping"
    # outbound rule before it can place a call at all — checked before reserving a call slot or
    # creating a Call row, so a doomed request never occupies either. Agent-less calls (no
    # agent_id at all) are unaffected; this only blocks a *named* agent with no assigned number.
    if agent_id is not None:
        from_number = await asyncio.to_thread(_resolve_outbound_caller_number, caller, agent_id, payload.to)
        if from_number is None:
            raise HTTPException(
                status_code=400,
                detail="This agent has no outbound phone number assigned. Add one under "
                "Telephony → Agent Mapping before placing outbound calls.",
            )

        allowed, reason = await asyncio.to_thread(_check_outbound_window, caller, agent_id)
        if not allowed:
            raise HTTPException(status_code=400, detail=reason)
    else:
        from_number = None

    # Dial gateway (app/services/dial_gateway.py): checked before a call slot is reserved or a Call row is created, so a
    # refused number leaves nothing behind. The ticket is what place_call below needs.
    try:
        ticket = await asyncio.to_thread(_authorise_dial, caller, payload.to)
    except dial_gateway.DialRefused as e:
        raise HTTPException(status_code=403, detail=e.message) from e

    call_id = await asyncio.to_thread(_reserve_and_create_call, caller, agent_id)

    logger.info("[call=%s] LIVEKIT_REQUEST_SENT", call_id)
    try:
        trunk_id = await asyncio.to_thread(_resolve_outbound_trunk_id, caller, from_number)
        result = await livekit_dispatch.place_call(
            to=payload.to, call_id=call_id, ticket=ticket, from_number=from_number, trunk_id=trunk_id
        )
    except livekit_dispatch.LiveKitNotConfigured as e:
        _mark_call_failed(caller, call_id, str(e))
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        _mark_call_failed(caller, call_id, str(e))
        raise HTTPException(status_code=502, detail=f"LiveKit call placement failed: {e}") from e

    _store_vobiz_call_uuid(caller, call_id, result.get("request_uuid"))
    logger.info("[call=%s] LIVEKIT_REQUEST_ACCEPTED participant=%s", call_id, result.get("request_uuid"))
    return PlaceCallResponse(**result)
