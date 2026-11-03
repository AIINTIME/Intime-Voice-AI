"""The public, API-key-protected API (`/api/v1`). Everything here is read-only except changing an agent's
status. Each route demands one scope; see app/services/api_keys.py for how keys are checked.

Responses are plain JSON built by app/services/public_data.py (the same builders the MCP server uses)."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.services import public_data
from app.services.api_keys import require_scope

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
    call = public_data.get_call(db, call_id, include_transcript=True, include_recording=True)
    if call is None:
        raise HTTPException(status_code=404, detail="Call not found")
    return call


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
