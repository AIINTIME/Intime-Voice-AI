"""The public, API-key-protected API (`/api/v1`). Everything here is read-only except changing an agent's
status and placing one outbound call (POST /calls, scope write:calls). Each route demands one scope; see app/services/api_keys.py for how keys are checked.

Responses are plain JSON built by app/services/public_data.py (the same builders the MCP server uses)."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.api_key import ApiKey
from app.models.catalogue import ACTION_PUBLISH
from app.schemas.base import CamelModel
from app.services import access as access_service
from app.services import api_calls, public_data
from app.services.api_keys import require_scope
from app.services.tenancy import view_only_detail

router = APIRouter(prefix="/api/v1", tags=["public-api"])

PAGE = Query(default=25, ge=1, le=public_data.MAX_PAGE, description="Page size (max 100)")
OFFSET = Query(default=0, ge=0)


def _page(data: list[dict], total: int, limit: int, offset: int) -> dict:
    return {"data": data, "total": total, "limit": limit, "offset": offset}


# --------------------------------------------------------------------------------------- calls


@router.get("/calls", dependencies=[Depends(require_scope("read:calls"))])
def list_calls(
    limit: int = PAGE,
    offset: int = OFFSET,
    direction: Literal["inbound", "outbound"] | None = None,
    disposition: str | None = None,
    agent_id: uuid.UUID | None = None,
    since: datetime | None = Query(default=None, description="Only calls started at/after this ISO-8601 time"),
    db: Session = Depends(get_db),
):
    data, total = public_data.list_calls(db, limit=limit, offset=offset, direction=direction, disposition=disposition, agent_id=agent_id, since=since)
    return _page(data, total, limit, offset)


@router.get("/calls/{call_id}", dependencies=[Depends(require_scope("read:calls"))])
def get_call(call_id: uuid.UUID, db: Session = Depends(get_db)):
    """One call: disposition (in_progress | completed | no_answer | failed), startedAt, endedAt, durationSec and the
    transcript. `no_answer` means it ended with no transcript. The id may also be a `scheduledCallId` from a queued call."""
    call = public_data.get_call(db, call_id, include_transcript=True, include_recording=True)
    if call is None:
        queued = public_data.get_queued_call(db, call_id)
        if queued is not None:
            return queued
        raise HTTPException(status_code=404, detail="Call not found")
    return call


class PlaceCallBody(CamelModel):
    agent_id: uuid.UUID
    to: str
    name: str | None = None
    email: str | None = None
    # Values the agent reads as {{context.key}}: name, business, goal, language, or any lowercase key (max 20).
    context: dict | None = None
    dry_run: bool = False


_place_call_scope = require_scope("write:calls")


@router.post("/calls", status_code=202, dependencies=[Depends(_place_call_scope)])
def place_call(
    body: PlaceCallBody,
    key: ApiKey = Depends(_place_call_scope),  # same object as above, so FastAPI runs the check once
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
):
    """Start ONE outbound call to ONE number with the chosen agent. Needs the `write:calls` scope and an Idempotency-Key
    header (a retry with the same key and body returns the first answer and never calls twice). `dryRun: true` checks
    everything and returns what would be dialled, without calling. Plain `def` on purpose: dialling uses asyncio.run, which
    is only safe off the event loop (FastAPI runs a plain def route in its thread pool)."""
    status_code, payload, replayed = api_calls.start_call(
        db,
        api_key=key,
        idempotency_key=idempotency_key,
        agent_id=body.agent_id,
        to=body.to,
        name=body.name,
        email=body.email,
        context=body.context,
        dry_run=body.dry_run,
    )
    return JSONResponse(payload, status_code=status_code, headers={"Idempotent-Replayed": "true"} if replayed else None)


# ----------------------------------------------------------------------------------- contacts


@router.get("/contacts", dependencies=[Depends(require_scope("read:contacts"))])
def list_contacts(limit: int = PAGE, offset: int = OFFSET, search: str | None = None, db: Session = Depends(get_db)):
    data, total = public_data.list_contacts(db, limit=limit, offset=offset, search=search)
    return _page(data, total, limit, offset)


@router.get("/contacts/{contact_id}", dependencies=[Depends(require_scope("read:contacts"))])
def get_contact(contact_id: uuid.UUID, db: Session = Depends(get_db)):
    contact = public_data.get_contact(db, contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found")
    return contact


# ------------------------------------------------------------------------------------- agents


@router.get("/agents", dependencies=[Depends(require_scope("read:agents"))])
def list_agents(
    limit: int = Query(default=50, ge=1, le=public_data.MAX_PAGE),
    offset: int = OFFSET,
    status: Literal["draft", "active", "paused"] | None = None,
    db: Session = Depends(get_db),
):
    data, total = public_data.list_agents(db, status=status, limit=limit, offset=offset)
    return _page(data, total, limit, offset)


@router.get("/agents/{agent_id}", dependencies=[Depends(require_scope("read:agents"))])
def get_agent(agent_id: uuid.UUID, db: Session = Depends(get_db)):
    agent = public_data.get_agent(db, agent_id)
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    return agent


class AgentStatusBody(BaseModel):
    status: Literal["draft", "active", "paused"]


@router.patch("/agents/{agent_id}/status", dependencies=[Depends(require_scope("write:agents"))])
def set_agent_status(agent_id: uuid.UUID, body: AgentStatusBody, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if agent is None or agent.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Agent not found")
    # Setting the status is Publish and Unpublish: the platform may have lowered it to View for this company (every way in is closed).
    if ACTION_PUBLISH in access_service.company_item_caps(db, agent.tenant_id):
        raise HTTPException(status_code=403, detail=view_only_detail([ACTION_PUBLISH]))
    agent.status = body.status
    db.commit()
    db.refresh(agent)
    return public_data.agent_out(agent)


# -------------------------------------------------------------------------------- compliance


@router.get("/compliance/breaches", dependencies=[Depends(require_scope("read:compliance"))])
def list_breaches(limit: int = PAGE, offset: int = OFFSET, tag: str | None = None, db: Session = Depends(get_db)):
    """Calls that carry QA breach tags (set in Call History)."""
    data, total = public_data.list_calls(db, limit=limit, offset=offset, breached_only=True, tag=tag)
    return _page(data, total, limit, offset)
