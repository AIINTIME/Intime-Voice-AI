import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.phone_number import PhoneNumber
from app.schemas.phone_number import PhoneNumberCreate, PhoneNumberListResponse, PhoneNumberOut, PhoneNumberUpdate
from app.services.livekit_inbound import deprovision_inbound_number, provision_inbound_number

router = APIRouter(prefix="/api/phone-numbers", tags=["phone-numbers"])


def _to_out(db: Session, phone: PhoneNumber) -> PhoneNumberOut:
    agent_name = None
    if phone.agent_id:
        agent_name = db.scalar(select(Agent.name).where(Agent.id == phone.agent_id))
    return PhoneNumberOut(
        id=phone.id,
        number=phone.number,
        label=phone.label,
        agent_id=phone.agent_id,
        agent_name=agent_name,
        enabled=phone.enabled,
        call_type=phone.call_type,
        provisioned=bool(phone.livekit_inbound_trunk_id and phone.livekit_dispatch_rule_id),
        created_at=phone.created_at,
        updated_at=phone.updated_at,
    )


async def _reprovision(db: Session, phone: PhoneNumber) -> None:
    """Tears down whatever LiveKit resources this number currently has (if any), then — if it's
    enabled, has an agent assigned, AND its Type includes "inbound" — provisions fresh ones.
    "outbound"-only numbers deliberately get no LiveKit inbound trunk/dispatch rule at all: they're
    never meant to ring in, only to be used as the agent's outbound Caller ID (see
    app/services/livekit_dispatch.py::place_call). A number with no agent assigned, a disabled
    one, or an outbound-only one is left with no real LiveKit inbound resources."""
    if phone.livekit_inbound_trunk_id or phone.livekit_dispatch_rule_id:
        await deprovision_inbound_number(
            trunk_id=phone.livekit_inbound_trunk_id, dispatch_rule_id=phone.livekit_dispatch_rule_id
        )
        phone.livekit_inbound_trunk_id = None
        phone.livekit_dispatch_rule_id = None

    if phone.enabled and phone.agent_id and phone.call_type in ("inbound", "both"):
        trunk_id, rule_id = await provision_inbound_number(
            number=phone.number, phone_number_id=phone.id, label=phone.label
        )
        phone.livekit_inbound_trunk_id = trunk_id
        phone.livekit_dispatch_rule_id = rule_id

    db.commit()
    db.refresh(phone)


@router.get("", response_model=PhoneNumberListResponse)
def list_phone_numbers(db: Session = Depends(get_db)):
    numbers = db.scalars(select(PhoneNumber).order_by(PhoneNumber.created_at.desc())).all()
    return PhoneNumberListResponse(numbers=[_to_out(db, n) for n in numbers])


@router.post("", response_model=PhoneNumberOut, status_code=201)
async def create_phone_number(payload: PhoneNumberCreate, db: Session = Depends(get_db)):
    if db.scalar(select(PhoneNumber).where(PhoneNumber.number == payload.number)):
        raise HTTPException(status_code=409, detail="This phone number is already added")
    if payload.agent_id and not db.get(Agent, payload.agent_id):
        raise HTTPException(status_code=404, detail="Agent not found")

    phone = PhoneNumber(
        number=payload.number, label=payload.label, agent_id=payload.agent_id, call_type=payload.call_type
    )
    db.add(phone)
    db.commit()
    db.refresh(phone)

    await _reprovision(db, phone)
    return _to_out(db, phone)


@router.patch("/{phone_id}", response_model=PhoneNumberOut)
async def update_phone_number(phone_id: uuid.UUID, payload: PhoneNumberUpdate, db: Session = Depends(get_db)):
    """Reassigning the agent, toggling enabled, or changing Type all change which (if any)
    LiveKit dispatch rule should exist for this number — so any change here re-provisions from
    scratch rather than trying to patch the live LiveKit resources in place."""
    phone = db.get(PhoneNumber, phone_id)
    if not phone:
        raise HTTPException(status_code=404, detail="Phone number not found")

    updates = payload.model_dump(exclude_unset=True)
    if "agent_id" in updates and updates["agent_id"] and not db.get(Agent, updates["agent_id"]):
        raise HTTPException(status_code=404, detail="Agent not found")

    needs_reprovision = "agent_id" in updates or "enabled" in updates or "call_type" in updates
    for field, value in updates.items():
        setattr(phone, field, value)
    db.commit()
    db.refresh(phone)

    if needs_reprovision:
        await _reprovision(db, phone)
    return _to_out(db, phone)


@router.delete("/{phone_id}", status_code=204)
async def delete_phone_number(phone_id: uuid.UUID, db: Session = Depends(get_db)):
    phone = db.get(PhoneNumber, phone_id)
    if not phone:
        raise HTTPException(status_code=404, detail="Phone number not found")

    if phone.livekit_inbound_trunk_id or phone.livekit_dispatch_rule_id:
        await deprovision_inbound_number(
            trunk_id=phone.livekit_inbound_trunk_id, dispatch_rule_id=phone.livekit_dispatch_rule_id
        )

    db.delete(phone)
    db.commit()
    return None
