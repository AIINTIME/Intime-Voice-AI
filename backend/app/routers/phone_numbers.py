import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.schemas.phone_number import PhoneNumberCreate, PhoneNumberListResponse, PhoneNumberOut, PhoneNumberUpdate

router = APIRouter(prefix="/api/phone-numbers", tags=["phone-numbers"])


def _to_out(phone: PhoneNumber) -> PhoneNumberOut:
    return PhoneNumberOut(
        id=phone.id,
        number=phone.number,
        label=phone.label,
        enabled=phone.enabled,
        created_at=phone.created_at,
        updated_at=phone.updated_at,
    )


@router.get("", response_model=PhoneNumberListResponse)
def list_phone_numbers(db: Session = Depends(get_db)):
    numbers = db.scalars(select(PhoneNumber).order_by(PhoneNumber.created_at.desc())).all()
    return PhoneNumberListResponse(numbers=[_to_out(n) for n in numbers])


@router.post("", response_model=PhoneNumberOut, status_code=201)
def create_phone_number(payload: PhoneNumberCreate, db: Session = Depends(get_db)):
    """Just registers the number as one this account owns — assigning it to an agent (and any
    real LiveKit provisioning that requires) happens separately, via
    app/routers/agent_routing_rules.py's "Agent Mapping" rules, not here."""
    if db.scalar(select(PhoneNumber).where(PhoneNumber.number == payload.number)):
        raise HTTPException(status_code=409, detail="This phone number is already added")

    phone = PhoneNumber(number=payload.number, label=payload.label)
    db.add(phone)
    db.commit()
    db.refresh(phone)
    return _to_out(phone)


@router.patch("/{phone_id}", response_model=PhoneNumberOut)
def update_phone_number(phone_id: uuid.UUID, payload: PhoneNumberUpdate, db: Session = Depends(get_db)):
    phone = db.get(PhoneNumber, phone_id)
    if not phone:
        raise HTTPException(status_code=404, detail="Phone number not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(phone, field, value)
    db.commit()
    db.refresh(phone)
    return _to_out(phone)


@router.delete("/{phone_id}", status_code=204)
def delete_phone_number(phone_id: uuid.UUID, db: Session = Depends(get_db)):
    phone = db.get(PhoneNumber, phone_id)
    if not phone:
        raise HTTPException(status_code=404, detail="Phone number not found")

    if db.scalar(select(AgentRoutingRule).where(AgentRoutingRule.phone_number_id == phone_id)):
        raise HTTPException(
            status_code=400,
            detail="This number is still used by one or more Agent Mapping rules — remove those first.",
        )

    db.delete(phone)
    db.commit()
    return None
