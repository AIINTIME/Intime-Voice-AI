import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.knowledge import AgentKnowledgeCollection, KnowledgeCollection
from app.schemas.agent import (
    AgentAnalyticsOut,
    AgentCreate,
    AgentListResponse,
    AgentOut,
    AgentStatusUpdate,
    AgentUpdate,
)

router = APIRouter(prefix="/api/agents", tags=["agents"])


def _to_agent_out(db: Session, agent: Agent) -> AgentOut:
    out = AgentOut.model_validate(agent)
    out.latest_draft_version = f"v{agent.live_version}"
    out.current_published_version = f"v{agent.live_version}" if agent.published_at else None
    out.knowledge_collection_ids = list(
        db.scalars(
            select(AgentKnowledgeCollection.collection_id).where(AgentKnowledgeCollection.agent_id == agent.id)
        )
    )
    return out


@router.get("", response_model=AgentListResponse)
def list_agents(
    search: str | None = None,
    client: str | None = None,
    status: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(Agent)
    if client:
        stmt = stmt.where(Agent.client == client)
    if status:
        stmt = stmt.where(Agent.status == status)
    if search:
        stmt = stmt.where(Agent.name.ilike(f"%{search}%"))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    stmt = stmt.order_by(Agent.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
    agents = db.scalars(stmt).all()

    return AgentListResponse(
        agents=[_to_agent_out(db, a) for a in agents],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{agent_id}", response_model=AgentOut)
def get_agent(agent_id: uuid.UUID, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return _to_agent_out(db, agent)


@router.post("", response_model=AgentOut, status_code=201)
def create_agent(payload: AgentCreate, db: Session = Depends(get_db)):
    agent = Agent(**payload.model_dump())
    db.add(agent)
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.patch("/{agent_id}", response_model=AgentOut)
def update_agent(agent_id: uuid.UUID, payload: AgentUpdate, db: Session = Depends(get_db)):
    """Every builder tab calls this with just the fields it owns — e.g. the LLM tab PATCHes
    only llmPrimary/llmFallback/temperature/maxTokens, replacing the old local-useState-only
    editing where every tab's changes vanished on refresh."""
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(agent, field, value)

    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.patch("/{agent_id}/status", response_model=AgentOut)
def update_agent_status(agent_id: uuid.UUID, payload: AgentStatusUpdate, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    agent.status = payload.status
    db.commit()
    db.refresh(agent)
    return _to_agent_out(db, agent)


@router.get("/{agent_id}/analytics", response_model=AgentAnalyticsOut)
def get_agent_analytics(agent_id: uuid.UUID, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    calls = db.scalars(select(Call).where(Call.agent_id == agent_id)).all()

    total_calls = len(calls)
    answered_calls = sum(1 for c in calls if c.ended_at is not None)
    durations = [c.duration_sec for c in calls if c.duration_sec is not None]
    avg_duration_sec = sum(durations) / len(durations) if durations else None
    last_call_at = max((c.started_at for c in calls), default=None)

    disposition_breakdown: dict[str, int] = {}
    for c in calls:
        disposition_breakdown[c.disposition] = disposition_breakdown.get(c.disposition, 0) + 1

    return AgentAnalyticsOut(
        total_calls=total_calls,
        answered_calls=answered_calls,
        avg_duration_sec=avg_duration_sec,
        last_call_at=last_call_at,
        disposition_breakdown=disposition_breakdown,
    )


@router.delete("/{agent_id}", status_code=204)
def delete_agent(agent_id: uuid.UUID, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    db.delete(agent)
    db.commit()
    return None


@router.get("/{agent_id}/knowledge-collections", response_model=list[uuid.UUID])
def list_agent_knowledge_collections(agent_id: uuid.UUID, db: Session = Depends(get_db)):
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return list(
        db.scalars(select(AgentKnowledgeCollection.collection_id).where(AgentKnowledgeCollection.agent_id == agent_id))
    )


@router.post("/{agent_id}/knowledge-collections/{collection_id}", status_code=204)
def attach_knowledge_collection(agent_id: uuid.UUID, collection_id: uuid.UUID, db: Session = Depends(get_db)):
    """Persists which Knowledge Base collections an agent uses on a live call — previously the
    Knowledge tab's attach toggle was local UI state only and reset on every page refresh."""
    agent = db.get(Agent, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    collection = db.get(KnowledgeCollection, collection_id)
    if not collection:
        raise HTTPException(status_code=404, detail="Collection not found")

    if not db.get(AgentKnowledgeCollection, (agent_id, collection_id)):
        db.add(AgentKnowledgeCollection(agent_id=agent_id, collection_id=collection_id))
        db.commit()
    return None


@router.delete("/{agent_id}/knowledge-collections/{collection_id}", status_code=204)
def detach_knowledge_collection(agent_id: uuid.UUID, collection_id: uuid.UUID, db: Session = Depends(get_db)):
    link = db.get(AgentKnowledgeCollection, (agent_id, collection_id))
    if link:
        db.delete(link)
        db.commit()
    return None
