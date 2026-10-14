import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.integration import Integration
from app.schemas.integration import (
    IntegrationCreate,
    IntegrationListResponse,
    IntegrationOut,
    IntegrationTestResponse,
    IntegrationUpdate,
)
from app.services.tool_webhook import call_tool_webhook

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


def _to_out(db: Session, integration: Integration) -> IntegrationOut:
    agent_ids = [uuid.UUID(a) if not isinstance(a, uuid.UUID) else a for a in (integration.agent_ids or [])]
    agent_names = []
    if agent_ids:
        rows = db.scalars(select(Agent.name).where(Agent.id.in_(agent_ids))).all()
        agent_names = list(rows)
    return IntegrationOut(
        id=integration.id,
        name=integration.name,
        url=integration.url,
        headers=integration.headers or [],
        agent_ids=agent_ids,
        agent_names=agent_names,
        created_at=integration.created_at,
        updated_at=integration.updated_at,
    )


@router.get("", response_model=IntegrationListResponse)
def list_integrations(db: Session = Depends(get_db)):
    integrations = db.scalars(select(Integration).order_by(Integration.created_at.desc())).all()
    return IntegrationListResponse(integrations=[_to_out(db, i) for i in integrations])


@router.post("", response_model=IntegrationOut, status_code=201)
def create_integration(payload: IntegrationCreate, db: Session = Depends(get_db)):
    integration = Integration(
        name=payload.name,
        url=payload.url,
        headers=[h.model_dump() for h in payload.headers],
        agent_ids=[str(a) for a in payload.agent_ids],
    )
    db.add(integration)
    db.commit()
    db.refresh(integration)
    return _to_out(db, integration)


@router.patch("/{integration_id}", response_model=IntegrationOut)
def update_integration(integration_id: uuid.UUID, payload: IntegrationUpdate, db: Session = Depends(get_db)):
    integration = db.get(Integration, integration_id)
    if not integration:
        raise HTTPException(status_code=404, detail="Integration not found")

    if payload.name is not None:
        integration.name = payload.name
    if payload.url is not None:
        integration.url = payload.url
    if payload.headers is not None:
        integration.headers = [h.model_dump() for h in payload.headers]
    if payload.agent_ids is not None:
        integration.agent_ids = [str(a) for a in payload.agent_ids]

    db.commit()
    db.refresh(integration)
    return _to_out(db, integration)


@router.delete("/{integration_id}", status_code=204)
def delete_integration(integration_id: uuid.UUID, db: Session = Depends(get_db)):
    integration = db.get(Integration, integration_id)
    if not integration:
        raise HTTPException(status_code=404, detail="Integration not found")
    db.delete(integration)
    db.commit()
    return None


@router.post("/{integration_id}/test", response_model=IntegrationTestResponse)
async def test_integration(integration_id: uuid.UUID, db: Session = Depends(get_db)):
    """Fires a real HTTP request at the saved URL — same real round-trip already proven for
    webhook Tools (app/services/tool_webhook.py), so a green result here means the URL genuinely
    works, not a fabricated response."""
    integration = db.get(Integration, integration_id)
    if not integration:
        raise HTTPException(status_code=404, detail="Integration not found")

    headers = {h["key"]: h["value"] for h in (integration.headers or []) if h.get("key")}
    try:
        result = await call_tool_webhook(
            url=integration.url, http_method="POST", headers=headers, timeout_ms=10000, arguments={}
        )
        ok = 200 <= result["status"] < 300
        return IntegrationTestResponse(ok=ok, status=result["status"], latency_ms=result["latency_ms"], body=result["body"])
    except Exception as e:
        return IntegrationTestResponse(ok=False, latency_ms=0, error=str(e))
