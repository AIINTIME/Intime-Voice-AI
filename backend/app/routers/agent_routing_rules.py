import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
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
from app.services.livekit_inbound import deprovision_inbound_number, provision_inbound_number, register_outbound_number
from app.services.number_providers import NumberProviderError, get_provider
from app.services.tenancy import Context, get_context, get_scoped, require_page, scope, stamp_new

logger = logging.getLogger("agent_routing_rules")

# Telephony page (Agent Mapping). Every route needs a login and the page. A mapping can only join an agent and a number
# that the caller can see, inside their own tenant.
router = APIRouter(prefix="/api/agent-routing-rules", tags=["agent-routing-rules"], dependencies=[Depends(require_page("telephony.agent_mapping"))])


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


def _existing_inbound_rule(db: Session, phone_number_id: uuid.UUID, exclude_rule_id: uuid.UUID | None = None):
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
    return db.scalar(stmt)


def _conflicting_inbound_rule(db: Session, phone_number_id: uuid.UUID, exclude_rule_id: uuid.UUID | None) -> bool:
    return _existing_inbound_rule(db, phone_number_id, exclude_rule_id) is not None


def _conflict_message(db: Session, existing) -> str:
    name = db.scalar(select(Agent.name).where(Agent.id == existing.agent_id)) if existing is not None else None
    return f"Inbound calls for this number already go to {name or 'another agent'}. Delete or disable that mapping first."


async def _carrier_ready(rule: AgentRoutingRule, phone: PhoneNumber) -> str | None:
    """After a mapping is saved, make the carrier side ready too, so a number bought earlier or added by hand works
    like one bought in the app: inbound -> the carrier sends the number's calls to LiveKit (attach to its trunk);
    outbound -> the number is on the carrier's LiveKit outbound trunk. Safe to repeat. Never fails the save: returns
    a warning for the user, or None. Numbers with no carrier recorded (added by hand) are skipped."""
    if not (rule.enabled and phone.enabled and phone.provider):
        return None
    try:
        if rule.direction == "inbound":
            return await get_provider(phone.provider).attach_inbound(phone.number)
        return await register_outbound_number(phone.provider, phone.number)
    except NumberProviderError as e:
        return e.message
    except Exception as e:
        logger.exception("ROUTING_RULE_CARRIER_STEP_FAILED rule=%s", rule.id)
        return f"Saved, but couldn't finish the carrier setup for {phone.number}: {e}"


def _with_warning(out, warning: str | None):
    if warning:
        out.warning = warning
    return out


def _is_provisioned(rule) -> bool:
    return bool(rule.livekit_inbound_trunk_id and rule.livekit_dispatch_rule_id)


async def _reprovision(db: Session, rule: AgentRoutingRule, phone: PhoneNumber) -> None:
    """Tears down whatever LiveKit resources this rule currently has (if any), then — if it's a
    real live inbound rule (enabled, direction="inbound", its number is enabled) — provisions
    fresh ones. "outbound" rules never provision anything; there's nothing to create, they just
    make place_call() use this number as the Caller ID the moment the row exists and is enabled."""
    old_trunk, old_rule = rule.livekit_inbound_trunk_id, rule.livekit_dispatch_rule_id
    wants_inbound = rule.direction == "inbound" and rule.enabled and phone.enabled
    number, label, rule_id = phone.number, phone.label, rule.id
    # End the open database transaction BEFORE the slow LiveKit calls: a connection left idle in a transaction can be closed by
    # the database pooler, and the final write of the new ids then fails after LiveKit was already set up (an "Internal Server
    # Error" with the row saved but never linked to its LiveKit line).
    db.commit()

    if old_trunk or old_rule:
        await deprovision_inbound_number(trunk_id=old_trunk, dispatch_rule_id=old_rule)
        rule.livekit_inbound_trunk_id = None
        rule.livekit_dispatch_rule_id = None

    new_trunk = new_dispatch = None
    if wants_inbound:
        new_trunk, new_dispatch = await provision_inbound_number(number=number, routing_rule_id=rule_id, label=label)
        rule.livekit_inbound_trunk_id = new_trunk
        rule.livekit_dispatch_rule_id = new_dispatch

    try:
        db.commit()
    except Exception:
        # The ids could not be saved: remove the LiveKit line we just made so it is not left behind unlinked.
        db.rollback()
        if new_trunk or new_dispatch:
            await deprovision_inbound_number(trunk_id=new_trunk, dispatch_rule_id=new_dispatch)
        raise
    db.refresh(rule)


@router.get("", response_model=AgentRoutingRuleListResponse)
def list_rules(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    rules = db.scalars(scope(select(AgentRoutingRule), AgentRoutingRule, ctx).order_by(AgentRoutingRule.created_at.desc())).all()
    return AgentRoutingRuleListResponse(rules=[_to_out(db, r) for r in rules])


@router.post("", response_model=AgentRoutingRuleOut, status_code=201)
async def create_rule(payload: AgentRoutingRuleCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if not get_scoped(db, Agent, payload.agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    phone = get_scoped(db, PhoneNumber, payload.phone_number_id, ctx)
    if not phone or phone.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Phone number not found")

    if payload.enabled:
        # The same agent + number + direction is already mapped and enabled: reuse it instead of adding a duplicate row.
        same = db.scalar(
            scope(select(AgentRoutingRule), AgentRoutingRule, ctx).where(
                AgentRoutingRule.agent_id == payload.agent_id,
                AgentRoutingRule.phone_number_id == payload.phone_number_id,
                AgentRoutingRule.direction == payload.direction,
                AgentRoutingRule.enabled.is_(True),
            )
        )
        if same is not None:
            if payload.direction == "inbound" and not _is_provisioned(same):
                await _provision_or_502(db, same, phone)  # an earlier attempt saved the row but never reached LiveKit
            return _with_warning(_to_out(db, same), await _carrier_ready(same, phone))

    if payload.direction == "inbound" and payload.enabled:
        existing = _existing_inbound_rule(db, payload.phone_number_id, None)
        if existing is not None:
            raise HTTPException(status_code=409, detail=_conflict_message(db, existing))

    rule = stamp_new(
        ctx,
        AgentRoutingRule(
            agent_id=payload.agent_id,
            phone_number_id=payload.phone_number_id,
            direction=payload.direction,
            enabled=payload.enabled,
        ),
    )
    db.add(rule)
    try:
        db.commit()
    except IntegrityError:  # the same agent + number + direction already exists (one this caller cannot see)
        db.rollback()
        raise HTTPException(status_code=409, detail="This mapping already exists.")
    db.refresh(rule)

    try:
        await _reprovision(db, rule, phone)
    except Exception as e:
        # Never leave an enabled inbound row that has no LiveKit line behind: it would block every retry with a 409.
        logger.exception("ROUTING_RULE_PROVISION_FAILED rule=%s", rule.id)
        db.rollback()
        db.delete(rule)
        db.commit()
        raise HTTPException(status_code=502, detail=f"Couldn't set up the inbound line in LiveKit: {e}") from e
    return _with_warning(_to_out(db, rule), await _carrier_ready(rule, phone))


async def _provision_or_502(db: Session, rule: AgentRoutingRule, phone: PhoneNumber) -> None:
    try:
        await _reprovision(db, rule, phone)
    except Exception as e:
        logger.exception("ROUTING_RULE_PROVISION_FAILED rule=%s", rule.id)
        db.rollback()
        raise HTTPException(status_code=502, detail=f"Couldn't set up the inbound line in LiveKit: {e}") from e


@router.patch("/{rule_id}", response_model=AgentRoutingRuleOut)
async def update_rule(rule_id: uuid.UUID, payload: AgentRoutingRuleUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    rule = get_scoped(db, AgentRoutingRule, rule_id, ctx)
    if not rule:
        raise HTTPException(status_code=404, detail="Routing rule not found")

    updates = payload.model_dump(exclude_unset=True)
    if "agent_id" in updates and not get_scoped(db, Agent, updates["agent_id"], ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    if "phone_number_id" in updates:
        new_phone = get_scoped(db, PhoneNumber, updates["phone_number_id"], ctx)
        if not new_phone or new_phone.deleted_at is not None:
            raise HTTPException(status_code=404, detail="Phone number not found")

    needs_reprovision = bool({"phone_number_id", "direction", "enabled"} & updates.keys())
    previous = {field: getattr(rule, field) for field in updates}
    for field, value in updates.items():
        setattr(rule, field, value)

    phone = db.get(PhoneNumber, rule.phone_number_id)
    if rule.direction == "inbound" and rule.enabled:
        existing = _existing_inbound_rule(db, rule.phone_number_id, rule.id)
        if existing is not None:
            detail = _conflict_message(db, existing)
            db.rollback()
            raise HTTPException(status_code=409, detail=detail)

    db.commit()
    db.refresh(rule)

    if needs_reprovision:
        try:
            await _reprovision(db, rule, phone)
        except Exception as e:
            logger.exception("ROUTING_RULE_PROVISION_FAILED rule=%s", rule.id)
            db.rollback()
            for field, value in previous.items():  # put the rule back the way it was
                setattr(rule, field, value)
            db.commit()
            raise HTTPException(status_code=502, detail=f"Couldn't set up the inbound line in LiveKit: {e}") from e
    return _with_warning(_to_out(db, rule), await _carrier_ready(rule, phone) if needs_reprovision else None)


@router.delete("/{rule_id}", status_code=204)
async def delete_rule(rule_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    rule = get_scoped(db, AgentRoutingRule, rule_id, ctx)
    if not rule:
        raise HTTPException(status_code=404, detail="Routing rule not found")

    if rule.livekit_inbound_trunk_id or rule.livekit_dispatch_rule_id:
        try:
            await deprovision_inbound_number(
                trunk_id=rule.livekit_inbound_trunk_id, dispatch_rule_id=rule.livekit_dispatch_rule_id
            )
        except Exception:
            # LiveKit being unreachable must never keep the mapping alive in our database.
            logger.exception("ROUTING_RULE_DEPROVISION_FAILED rule=%s", rule.id)

    db.delete(rule)
    db.commit()
    return None
