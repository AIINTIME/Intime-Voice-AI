import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class PhoneNumberCreate(CamelModel):
    number: str
    label: str | None = None


class PhoneNumberUpdate(CamelModel):
    label: str | None = None
    enabled: bool | None = None


class PhoneNumberOut(CamelModel):
    id: uuid.UUID
    number: str
    label: str | None
    enabled: bool
    deleted_at: datetime | None = None
    provider: str | None = None  # which carrier it was bought from; None = added by hand
    provider_ref: str | None = None  # the carrier's own id for this number
    purchased_at: datetime | None = None  # when it was bought; None = added by hand
    purchase_monthly_fee: float | None = None
    purchase_currency: str | None = None
    created_at: datetime
    updated_at: datetime


class PhoneNumberListResponse(CamelModel):
    numbers: list[PhoneNumberOut]


class NumberProviderOut(CamelModel):
    """The carrier the "Buy Phone Numbers" pop-up currently talks to, and whether it's usable."""

    key: str
    label: str
    configured: bool
    missing: list[str]  # settings still unset when not configured


class CountryOut(CamelModel):
    code: str
    name: str
    providers: list[str] = []  # keys of the carriers that sell numbers here, so the pop-up can filter by carrier


class ProviderErrorOut(CamelModel):
    provider: str
    label: str
    message: str


class AvailableNumberOut(CamelModel):
    provider: str  # carrier key to buy from
    provider_label: str
    number: str
    country: str
    region: str | None
    locality: str | None
    number_type: str | None
    monthly_fee: float | None
    setup_fee: float | None
    currency: str | None
    needs_verification: bool
    minimum_commitment_months: int | None = None  # months it must be kept once bought; empty = no minimum


class CarrierNumberStatusOut(CamelModel):
    """A number of this account that its carrier says cannot make calls yet. Only such numbers are listed."""

    number: str
    state: str  # verification_required | blocked | inactive
    message: str | None


class AvailableNumbersResponse(CamelModel):
    """Numbers from every configured carrier, plus the carriers that failed (so one outage
    doesn't hide the rest)."""

    numbers: list[AvailableNumberOut]
    errors: list[ProviderErrorOut]


class PurchaseRequest(CamelModel):
    number: str  # E.164
    provider: str  # carrier key the number was listed under
    label: str | None = None
    # The price AvailableNumberOut showed for this number in the search results it came from, sent back so it can be
    # recorded with the purchase (the carrier does not necessarily repeat it on the purchase call itself). Optional:
    # a client that has no price for this number (or chooses not to send it) just leaves no purchase price on record.
    monthly_fee: float | None = None
    currency: str | None = None


class PurchaseResponse(CamelModel):
    number: PhoneNumberOut
    warning: str | None = None  # bought and saved, but a follow-up step (SIP trunk attach) failed
