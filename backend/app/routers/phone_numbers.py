import logging
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.schemas.phone_number import (
    AvailableNumberOut,
    CountryOut,
    NumberProviderOut,
    PhoneNumberCreate,
    PhoneNumberListResponse,
    PhoneNumberOut,
    PhoneNumberUpdate,
    PurchaseRequest,
    PurchaseResponse,
)
from app.services.livekit_inbound import register_outbound_number, unregister_outbound_number
from app.services.number_providers import NumberProvider, NumberProviderError, get_active_provider
from app.services.number_providers.base import ProviderNotConfigured

logger = logging.getLogger("phone_numbers")

router = APIRouter(prefix="/api/phone-numbers", tags=["phone-numbers"])

E164 = re.compile(r"^\+[1-9]\d{6,14}$")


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


def _active_provider() -> NumberProvider:
    try:
        return get_active_provider()
    except NumberProviderError as e:
        raise HTTPException(status_code=400, detail=e.message) from e


def _provider_error(e: NumberProviderError) -> HTTPException:
    """Missing credentials is the caller's setup problem (400); anything else is the carrier
    failing or refusing (502), so the UI can tell "configure it" from "try again / different number"."""
    return HTTPException(status_code=400 if isinstance(e, ProviderNotConfigured) else 502, detail=e.message)


@router.get("/provider", response_model=NumberProviderOut)
def get_number_provider():
    """Which carrier "Buy Phone Numbers" is currently wired to (chosen by the admin), and whether
    its credentials are set — so the pop-up can say what's missing instead of just failing."""
    provider = _active_provider()
    missing = provider.missing_config()
    return NumberProviderOut(key=provider.key, label=provider.label, configured=not missing, missing=missing)


@router.get("/available-countries", response_model=list[CountryOut])
async def list_available_countries():
    provider = _active_provider()
    try:
        return [CountryOut(code=c.code, name=c.name) for c in await provider.list_countries()]
    except NumberProviderError as e:
        raise _provider_error(e) from e


@router.get("/available", response_model=list[AvailableNumberOut])
async def search_available_numbers(
    country: str = Query(min_length=2, max_length=2, description="ISO country code, e.g. IN or US"),
    search: str | None = Query(default=None, max_length=20, description="Digits the number should contain"),
    limit: int = Query(default=20, ge=1, le=50),
):
    """Numbers the active carrier has for sale, minus any this account already has."""
    provider = _active_provider()
    try:
        found = await provider.search(country.upper(), search.strip() if search else None, limit)
    except NumberProviderError as e:
        raise _provider_error(e) from e
    return [
        AvailableNumberOut(
            number=n.number,
            country=n.country,
            region=n.region,
            locality=n.locality,
            number_type=n.number_type,
            monthly_fee=n.monthly_fee,
            setup_fee=n.setup_fee,
            currency=n.currency,
            needs_verification=n.needs_verification,
        )
        for n in found
    ]


@router.post("/purchase", response_model=PurchaseResponse, status_code=201)
async def purchase_phone_number(payload: PurchaseRequest, db: Session = Depends(get_db)):
    """Buys the number from the active carrier (this spends real money) and adds it to this
    account's Phone Numbers — from there, mapping it to an agent works exactly like any other
    number. Checks for a duplicate BEFORE buying so a repeat click can never charge twice."""
    number = payload.number.strip()
    if not E164.match(number):
        raise HTTPException(status_code=422, detail="Number must be in international format, e.g. +14155550100.")
    if db.scalar(select(PhoneNumber).where(PhoneNumber.number == number)):
        raise HTTPException(status_code=409, detail="This phone number is already added")

    provider = _active_provider()
    try:
        result = await provider.purchase(number)
    except NumberProviderError as e:
        raise _provider_error(e) from e

    try:
        phone = PhoneNumber(number=number, label=payload.label, provider=provider.key)
        db.add(phone)
        db.commit()
        db.refresh(phone)
    except Exception as e:
        db.rollback()
        logger.exception("PURCHASED_NUMBER_NOT_SAVED provider=%s number=%s ref=%s", provider.key, number, result.provider_ref)
        raise HTTPException(
            status_code=500,
            detail=f"{number} was bought from {provider.label} but couldn't be saved here. "
            "Add it manually with 'Add Phone Number' — don't buy it again.",
        ) from e

    logger.info("NUMBER_PURCHASED provider=%s number=%s ref=%s", provider.key, number, result.provider_ref)

    # Make it dial-out-ready with no trip to the LiveKit dashboard. A failure here is only a warning:
    # the number is already paid for and saved, and must never be lost over a LiveKit hiccup.
    trunk_warning = await register_outbound_number(provider.key, number)
    warnings = [w for w in (result.warning, trunk_warning) if w]
    return PurchaseResponse(number=_to_out(phone), warning=" ".join(warnings) or None)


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
async def delete_phone_number(phone_id: uuid.UUID, db: Session = Depends(get_db)):
    phone = db.get(PhoneNumber, phone_id)
    if not phone:
        raise HTTPException(status_code=404, detail="Phone number not found")

    if db.scalar(select(AgentRoutingRule).where(AgentRoutingRule.phone_number_id == phone_id)):
        raise HTTPException(
            status_code=400,
            detail="This number is still used by one or more Agent Mapping rules — remove those first.",
        )

    provider, number = phone.provider, phone.number
    db.delete(phone)
    db.commit()
    # Keep the carrier's LiveKit outbound trunk in step (numbers added by hand have no provider: skipped).
    if provider:
        await unregister_outbound_number(provider, number)
    return None
