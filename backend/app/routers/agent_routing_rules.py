import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.schemas.agent_routing_rule import (
    AgentRoutingRuleCreate,
    AgentRoutingRuleListResponse,
    AgentRoutingRuleOut,
    AgentRoutingRuleUpdate,
)
from app.services.livekit_inbound import deprovision_inbound_number, provision_inbound_number

router = APIRouter(prefix="/api/agent-routing-rules", tags=["agent-routing-rules"])


def _to_out(db: Session, rule: AgentRoutingRule) -> AgentRoutingRuleOut:
    agent_name = db.scalar(select(Agent.name).where(Agent.id == rule.agent_id))
    phone_number = db.scalar(select(PhoneNumber.number).where(PhoneNumber.id == rule.phone_number_id))
    return AgentRoutingRuleOut(
        id=rule.id,
        agent_id=rule.agent_id,
        agent_name=agent_name,
        phone_number_id=rule.phone_number_id,
        phone_number=phone_number,
        direction=rule.direction,
        enabled=rule.enabled,
        provisioned=bool(rule.livekit_inbound_trunk_id and rule.livekit_dispatch_rule_id),
        created_at=rule.created_at,
        updated_at=rule.updated_at,
    )


def _conflicting_inbound_rule(db: Session, phone_number_id: uuid.UUID, exclude_rule_id: uuid.UUID | None) -> bool:
    """A real technical constraint, not just data hygiene: a phone number's LiveKit dispatch rule
    can only auto-dispatch to one agent, so at most one ENABLED "inbound" rule may exist per
    number at a time. Disabled rules don't count — they have no live LiveKit resources anyway."""
    stmt = select(AgentRoutingRule).where(
        AgentRoutingRule.phone_number_id == phone_number_id,
        AgentRoutingRule.direction == "inbound",
        AgentRoutingRule.enabled.is_(True),
    )
    if exclude_rule_id:
        stmt = stmt.where(AgentRoutingRule.id != exclude_rule_id)
    return db.scalar(stmt) is not None


async def _reprovision(db: Session, rule: AgentRoutingRule, phone: PhoneNumber) -> None:
    """Tears down whatever LiveKit resources this rule currently has (if any), then — if it's a
    real live inbound rule (enabled, direction="inbound", its number is enabled) — provisions
    fresh ones. "outbound" rules never provision anything; there's nothing to create, they just
    make place_call() use this number as the Caller ID the moment the row exists and is enabled."""
    if rule.livekit_inbound_trunk_id or rule.livekit_dispatch_rule_id:
        await deprovision_inbound_number(
            trunk_id=rule.livekit_inbound_trunk_id, dispatch_rule_id=rule.livekit_dispatch_rule_id
        )
        rule.livekit_inbound_trunk_id = None
        rule.livekit_dispatch_rule_id = None

    if rule.direction == "inbound" and rule.enabled and phone.enabled:
        trunk_id, dispatch_rule_id = await provision_inbound_number(
            number=phone.number, routing_rule_id=rule.id, label=phone.label
        )
        rule.livekit_inbound_trunk_id = trunk_id
        rule.livekit_dispatch_rule_id = dispatch_rule_id

    db.commit()
    db.refresh(rule)


@router.get("", response_model=AgentRoutingRuleListResponse)
def list_rules(db: Session = Depends(get_db)):
    rules = db.scalars(select(AgentRoutingRule).order_by(AgentRoutingRule.created_at.desc())).all()
    return AgentRoutingRuleListResponse(rules=[_to_out(db, r) for r in rules])


@router.post("", response_model=AgentRoutingRuleOut, status_code=201)
async def create_rule(payload: AgentRoutingRuleCreate, db: Session = Depends(get_db)):
    if not db.get(Agent, payload.agent_id):
        raise HTTPException(status_code=404, detail="Agent not found")
    phone = db.get(PhoneNumber, payload.phone_number_id)
    if not phone:
        raise HTTPException(status_code=404, detail="Phone number not found")
    if payload.direction == "inbound" and payload.enabled and _conflicting_inbound_rule(db, payload.phone_number_id, None):
        raise HTTPException(
            status_code=409,
            detail="Another agent already handles inbound calls for this number — disable that rule first.",
        )

    rule = AgentRoutingRule(
        agent_id=payload.agent_id,
        phone_number_id=payload.phone_number_id,
        direction=payload.direction,
        enabled=payload.enabled,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)

    await _reprovision(db, rule, phone)
    return _to_out(db, rule)


@router.patch("/{rule_id}", response_model=AgentRoutingRuleOut)
async def update_rule(rule_id: uuid.UUID, payload: AgentRoutingRuleUpdate, db: Session = Depends(get_db)):
    rule = db.get(AgentRoutingRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Routing rule not found")

    updates = payload.model_dump(exclude_unset=True)
    if "agent_id" in updates and not db.get(Agent, updates["agent_id"]):
        raise HTTPException(status_code=404, detail="Agent not found")
    if "phone_number_id" in updates and not db.get(PhoneNumber, updates["phone_number_id"]):
        raise HTTPException(status_code=404, detail="Phone number not found")

    needs_reprovision = bool({"phone_number_id", "direction", "enabled"} & updates.keys())
    for field, value in updates.items():
        setattr(rule, field, value)

    phone = db.get(PhoneNumber, rule.phone_number_id)
    if rule.direction == "inbound" and rule.enabled and _conflicting_inbound_rule(db, rule.phone_number_id, rule.id):
        raise HTTPException(
            status_code=409,
            detail="Another agent already handles inbound calls for this number — disable that rule first.",
        )

    db.commit()
    db.refresh(rule)

    if needs_reprovision:
        await _reprovision(db, rule, phone)
    return _to_out(db, rule)


@router.delete("/{rule_id}", status_code=204)
async def delete_rule(rule_id: uuid.UUID, db: Session = Depends(get_db)):
    rule = db.get(AgentRoutingRule, rule_id)
    if not rule:
        raise HTTPException(status_code=404, detail="Routing rule not found")

    if rule.livekit_inbound_trunk_id or rule.livekit_dispatch_rule_id:
        await deprovision_inbound_number(
            trunk_id=rule.livekit_inbound_trunk_id, dispatch_rule_id=rule.livekit_dispatch_rule_id
        )

    db.delete(rule)
    db.commit()
    return None
