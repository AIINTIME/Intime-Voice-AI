import asyncio
import logging
import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.schemas.phone_number import (
    AvailableNumberOut,
    AvailableNumbersResponse,
    CarrierNumberStatusOut,
    CountryOut,
    NumberProviderOut,
    ProviderErrorOut,
    PhoneNumberCreate,
    PhoneNumberListResponse,
    PhoneNumberOut,
    PhoneNumberUpdate,
    PurchaseRequest,
    PurchaseResponse,
)
from app.services import audit, number_status, recycle_bin
from app.services.livekit_inbound import register_outbound_number, unregister_outbound_number
from app.services.telephony_resolver import provider_row_ref
from app.services.number_providers import NumberProvider, NumberProviderError, get_enabled_providers, get_provider
from app.services.number_providers.base import ProviderNotConfigured
from app.services.tenancy import Context, get_context, get_scoped, require_admin, require_page, scope, stamp_new

logger = logging.getLogger("phone_numbers")

# Telephony page. Every route needs a login and the page; numbers are this tenant's (a User: only those assigned to or
# created by them). Buying a number spends real money on the shared carrier account, so only an Admin may do that.
router = APIRouter(prefix="/api/phone-numbers", tags=["phone-numbers"], dependencies=[Depends(require_page("telephony.phone_numbers"))])

E164 = re.compile(r"^\+[1-9]\d{6,14}$")


def _number_taken(db: Session, number: str) -> bool:
    """A phone number is unique across the WHOLE platform (one carrier, one number), so a duplicate held by another
    tenant must be refused as well. Raw SQL on purpose: the tenant safety net would hide the other tenants' rows. Only
    a yes or no leaves this function, never whose number it is."""
    return db.execute(text("select 1 from phone_numbers where number = :n limit 1"), {"n": number}).first() is not None


def _to_out(phone: PhoneNumber) -> PhoneNumberOut:
    return PhoneNumberOut(
        id=phone.id,
        number=phone.number,
        label=phone.label,
        enabled=phone.enabled,
        deleted_at=phone.deleted_at,
        provider=phone.provider,
        provider_ref=phone.provider_ref,
        purchased_at=phone.purchased_at,
        purchase_monthly_fee=phone.purchase_monthly_fee,
        purchase_currency=phone.purchase_currency,
        created_at=phone.created_at,
        updated_at=phone.updated_at,
    )


@router.get("", response_model=PhoneNumberListResponse)
def list_phone_numbers(
    trash: bool = Query(default=False, description="The Telephony recycle bin: soft-deleted numbers instead of active ones"),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    stmt = scope(select(PhoneNumber), PhoneNumber, ctx).where(PhoneNumber.deleted_at.is_not(None) if trash else PhoneNumber.deleted_at.is_(None))
    numbers = db.scalars(stmt.order_by(PhoneNumber.deleted_at.desc() if trash else PhoneNumber.created_at.desc())).all()
    return PhoneNumberListResponse(numbers=[_to_out(n) for n in numbers])


@router.post("", response_model=PhoneNumberOut, status_code=201)
def create_phone_number(payload: PhoneNumberCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Just registers the number as one this account owns — assigning it to an agent (and any
    real LiveKit provisioning that requires) happens separately, via
    app/routers/agent_routing_rules.py's "Agent Mapping" rules, not here."""
    if _number_taken(db, payload.number):
        raise HTTPException(status_code=409, detail="This phone number is already added")

    phone = stamp_new(ctx, PhoneNumber(number=payload.number, label=payload.label))
    db.add(phone)
    try:
        db.flush()
        audit.record(db, "phone_number.added", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone.id, details={"number": phone.number, "label": phone.label})
        db.commit()
    except IntegrityError:  # someone added the same number a moment ago
        db.rollback()
        raise HTTPException(status_code=409, detail="This phone number is already added")
    db.refresh(phone)
    return _to_out(phone)


def _enabled_providers(db: Session) -> list[NumberProvider]:
    try:
        return get_enabled_providers(db)
    except NumberProviderError as e:
        raise HTTPException(status_code=400, detail=e.message) from e


def _configured_providers(db: Session) -> list[NumberProvider]:
    return [p for p in _enabled_providers(db) if not p.missing_config()]


def _provider_error(e: NumberProviderError) -> HTTPException:
    """Missing credentials is the caller's setup problem (400); anything else is the carrier
    failing or refusing (502), so the UI can tell "configure it" from "try again / different number"."""
    return HTTPException(status_code=400 if isinstance(e, ProviderNotConfigured) else 502, detail=e.message)


def _failure_message(e: Exception) -> str:
    return e.message if isinstance(e, NumberProviderError) else "The carrier didn't respond. Try again."


@router.get("/carrier-status", response_model=list[CarrierNumberStatusOut])
async def carrier_status(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """The numbers of THIS account that their carrier says cannot make calls yet (identity or KYC pending, blocked,
    inactive). Only those are listed: a number that is fine, or whose carrier says nothing, does not appear. The carrier
    account is shared by every organisation, so only this organisation's own numbers are ever looked up or returned.
    A carrier that cannot be reached is skipped, never an error."""
    mine = [n for (n,) in db.execute(scope(select(PhoneNumber.number), PhoneNumber, ctx)).all()]
    found = await number_status.blocking_statuses(mine)
    return [CarrierNumberStatusOut(number=num, state=s.state, message=s.message) for num, s in sorted(found.items())]


@router.get("/providers", response_model=list[NumberProviderOut])
def list_number_providers(db: Session = Depends(get_db)):
    """Every carrier switched on in the Super Admin's Telephony Providers screen, and whether each one's credentials are
    fully set — so the pop-up can say what's missing instead of just failing."""
    return [
        NumberProviderOut(key=p.key, label=p.label, configured=not (missing := p.missing_config()), missing=missing)
        for p in _enabled_providers(db)
    ]


@router.get("/available-countries", response_model=list[CountryOut])
async def list_available_countries(db: Session = Depends(get_db)):
    """Countries where any configured carrier sells numbers (one carrier failing doesn't hide the rest)."""
    providers = _configured_providers(db)
    if not providers:
        raise HTTPException(status_code=400, detail="No number provider is configured — set one up in the Super Admin's Telephony Providers screen.")
    results = await asyncio.gather(*(p.list_countries() for p in providers), return_exceptions=True)
    countries: dict[str, str] = {}
    sold_by: dict[str, list[str]] = {}
    failures: list[Exception] = []
    for provider, res in zip(providers, results):
        if isinstance(res, BaseException):
            logger.warning("NUMBER_COUNTRIES_FAILED provider=%s error=%r", provider.key, res)
            failures.append(res)  # type: ignore[arg-type]
            continue
        for c in res:
            countries.setdefault(c.code, c.name)
            if provider.key not in sold_by.setdefault(c.code, []):
                sold_by[c.code].append(provider.key)
    if not countries and failures:
        first = failures[0]
        raise _provider_error(first) if isinstance(first, NumberProviderError) else HTTPException(
            status_code=502, detail=_failure_message(first)
        )
    return [
        CountryOut(code=code, name=name, providers=sold_by.get(code, []))
        for code, name in sorted(countries.items(), key=lambda kv: kv[1])
    ]


@router.get("/available", response_model=AvailableNumbersResponse)
async def search_available_numbers(
    country: str = Query(min_length=2, max_length=2, description="ISO country code, e.g. IN or US"),
    search: str | None = Query(default=None, max_length=20, description="Digits the number should contain"),
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    """Numbers every configured carrier has for sale in this country, minus any this account already has.
    A carrier that fails is reported in `errors` while the others' numbers are still returned."""
    providers = _configured_providers(db)
    if not providers:
        raise HTTPException(status_code=400, detail="No number provider is configured — set one up in the Super Admin's Telephony Providers screen.")
    query = search.strip() if search else None
    results = await asyncio.gather(*(p.search(country.upper(), query, limit) for p in providers), return_exceptions=True)

    numbers: list[AvailableNumberOut] = []
    errors: list[ProviderErrorOut] = []
    for provider, res in zip(providers, results):
        if isinstance(res, BaseException):
            logger.warning("NUMBER_SEARCH_FAILED provider=%s country=%s error=%r", provider.key, country, res)
            errors.append(ProviderErrorOut(provider=provider.key, label=provider.label, message=_failure_message(res)))
            continue
        numbers.extend(
            AvailableNumberOut(
                provider=provider.key,
                provider_label=provider.label,
                number=n.number,
                country=n.country,
                region=n.region,
                locality=n.locality,
                number_type=n.number_type,
                monthly_fee=n.monthly_fee,
                setup_fee=n.setup_fee,
                currency=n.currency,
                needs_verification=n.needs_verification,
                minimum_commitment_months=n.minimum_commitment_months,
            )
            for n in res
        )
    if errors and not numbers and len(errors) == len(providers):
        raise HTTPException(status_code=502, detail=errors[0].message)
    numbers.sort(key=lambda n: (n.monthly_fee is None, n.monthly_fee or 0.0))
    return AvailableNumbersResponse(numbers=numbers, errors=errors)


@router.post("/purchase", response_model=PurchaseResponse, status_code=201, dependencies=[Depends(require_admin)])
async def purchase_phone_number(payload: PurchaseRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Buys the number from the carrier the user picked (this spends real money) and adds it to this
    account's Phone Numbers — from there, mapping it to an agent works exactly like any other
    number. Checks for a duplicate BEFORE buying so a repeat click can never charge twice."""
    number = payload.number.strip()
    if not E164.match(number):
        raise HTTPException(status_code=422, detail="Number must be in international format, e.g. +14155550100.")
    if _number_taken(db, number):
        raise HTTPException(status_code=409, detail="This phone number is already added")

    try:
        provider = get_provider(payload.provider, db)
    except NumberProviderError as e:
        raise HTTPException(status_code=422, detail=e.message) from e
    try:
        result = await provider.purchase(number)
    except NumberProviderError as e:
        raise _provider_error(e) from e

    link = provider_row_ref(db, provider.key)  # (carrier row id, provider_key); None = no row to link, the number is still saved
    try:
        phone = stamp_new(
            ctx,
            PhoneNumber(
                number=number,
                label=payload.label,
                provider=link[1] if link else provider.key,
                provider_id=link[0] if link else None,
                provider_ref=result.provider_ref,
                purchased_at=datetime.now(timezone.utc),
                purchase_monthly_fee=payload.monthly_fee,
                purchase_currency=payload.currency,
            ),
        )
        db.add(phone)
        db.commit()
        db.refresh(phone)
        # Its own commit, after the number is saved: the money is already spent, so a problem with the audit table must never lose the number.
        audit.record_separately(
            "phone_number.purchased", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone.id,
            details={"number": number, "provider": provider.key, "label": payload.label},
        )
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
    # Say it now if the carrier already says this number cannot make calls (identity / KYC pending, ...). Only then.
    blocked = (await number_status.blocking_statuses([number], fresh=True)).get(number)
    status_warning = f"Bought, but it cannot make calls yet. {blocked.message}" if blocked and blocked.message else None
    warnings = [w for w in (result.warning, trunk_warning, status_warning) if w]
    return PurchaseResponse(number=_to_out(phone), warning=" ".join(warnings) or None)


@router.patch("/{phone_id}", response_model=PhoneNumberOut)
def update_phone_number(phone_id: uuid.UUID, payload: PhoneNumberUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    phone = get_scoped(db, PhoneNumber, phone_id, ctx)
    if not phone or phone.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Phone number not found")

    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(phone, field, value)
    audit.record(db, "phone_number.updated", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone.id, details={"number": phone.number, "fields": sorted(changes)})
    db.commit()
    db.refresh(phone)
    return _to_out(phone)


@router.delete("/{phone_id}", status_code=204)
async def delete_phone_number(phone_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Moves the number to the Telephony recycle bin (`deleted_at`) — not a real row delete. It stops taking calls right
    away: the carrier's LiveKit outbound trunk is unregistered now (numbers added by hand have no provider: skipped),
    same as a soft-deleted Agent dropping out of active lists immediately. Vobiz (or any other carrier) itself is never
    contacted to release the number — that stays a billing decision between the company and its carrier.

    Unless the company has turned the Telephony recycle bin off (Settings > Recycle Bin): then this immediately
    follows with the same permanent delete `delete_phone_number_permanently` does, in one request."""
    phone = get_scoped(db, PhoneNumber, phone_id, ctx)
    if not phone or phone.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Phone number not found")

    if db.scalar(select(AgentRoutingRule).where(AgentRoutingRule.phone_number_id == phone_id)):
        raise HTTPException(
            status_code=400,
            detail="This number is still used by one or more Agent Mapping rules — remove those first.",
        )

    provider, number = phone.provider, phone.number
    # Read before any mutation: on a missing-table rollback (see app/services/recycle_bin.py) there is nothing yet
    # in this transaction to lose.
    skip_bin = not recycle_bin.enabled(db, ctx.tenant_id, recycle_bin.KIND_TELEPHONY)
    phone.deleted_at = datetime.now(timezone.utc)
    audit.record(db, "phone_number.deleted", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone_id, details={"number": number, "provider": provider})
    if skip_bin:
        audit.record(db, "phone_number.purged", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone_id, details={"number": number, "provider": provider})
        db.delete(phone)
    db.commit()
    if provider:
        await unregister_outbound_number(provider, number)
    return None


@router.post("/{phone_id}/restore", response_model=PhoneNumberOut)
async def restore_phone_number(phone_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Takes a number out of the Telephony recycle bin. Re-registers it on the carrier's LiveKit outbound trunk (undoing
    the delete's unregister) so it can be assigned to an Agent Mapping rule again. A failure here is only a warning:
    the number comes back from the recycle bin either way — the same tolerance the purchase route already gives a
    LiveKit hiccup."""
    phone = get_scoped(db, PhoneNumber, phone_id, ctx)
    if not phone or phone.deleted_at is None:
        raise HTTPException(status_code=404, detail="Phone number not found in the Recycle bin")
    phone.deleted_at = None
    audit.record(db, "phone_number.restored", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone.id, details={"number": phone.number})
    db.commit()
    db.refresh(phone)
    if phone.provider:
        await register_outbound_number(phone.provider, phone.number)
    return _to_out(phone)


@router.delete("/{phone_id}/permanent", status_code=204)
async def delete_phone_number_permanently(phone_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Deletes a number that is in the Recycle bin from the database for good. It cannot be undone. No call, call usage or
    scheduled-call row ever records which number carried it (confirmed: none of those tables has a phone_numbers
    foreign key), so nothing needs a "Deleted number" placeholder the way a purged Agent or Contact does."""
    phone = get_scoped(db, PhoneNumber, phone_id, ctx)
    if not phone or phone.deleted_at is None:
        raise HTTPException(status_code=404, detail="Phone number not found in the Recycle bin")
    number, provider = phone.number, phone.provider
    audit.record(db, "phone_number.purged", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="phone_number", entity_id=phone_id, details={"number": number, "provider": provider})
    db.delete(phone)
    db.commit()
    return None
