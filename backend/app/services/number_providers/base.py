"""The contract every carrier adapter fulfils, so the "Buy Phone Numbers" pop-up never has to know
which carrier is behind it. To support a new carrier: add a module with a NumberProvider subclass
and register it in number_providers/__init__.py — nothing in the router or the UI changes.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx


class NumberProviderError(Exception):
    """A carrier call failed or was refused. `message` is safe to show to the user."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class ProviderNotConfigured(NumberProviderError):
    """The active carrier's credentials aren't set on the server."""


@dataclass
class Country:
    code: str  # ISO 3166-1 alpha-2, e.g. "IN"
    name: str


@dataclass
class AvailableNumber:
    number: str  # E.164, e.g. "+14155550100"
    country: str  # ISO code
    region: str | None = None
    locality: str | None = None
    number_type: str | None = None  # "local" | "mobile" | "toll free" ...
    monthly_fee: float | None = None
    setup_fee: float | None = None
    currency: str | None = None
    # True when the carrier needs an address/identity on file before the number activates.
    needs_verification: bool = False
    # Months the number must be kept (and paid for) once bought. None or 0: no minimum.
    minimum_commitment_months: int | None = None


# What a carrier says about a number this account already owns, in words every carrier shares. A carrier maps its own
# fields to these states in its own module; the Telephony page, the purchase warning and the campaign check read only
# these. UNKNOWN (the default for a carrier that has no mapping yet) shows nothing and blocks nothing.
STATE_READY = "ready"
STATE_VERIFICATION_REQUIRED = "verification_required"  # identity / address / KYC not approved yet: calls are refused
STATE_BLOCKED = "blocked"
STATE_INACTIVE = "inactive"
STATE_UNKNOWN = "unknown"
BLOCKING_STATES = (STATE_VERIFICATION_REQUIRED, STATE_BLOCKED, STATE_INACTIVE)


@dataclass
class NumberStatus:
    state: str
    message: str | None = None  # plain words for the user, set for the blocking states


@dataclass
class PurchaseResult:
    number: str
    provider_ref: str | None = None
    # Set when the number was bought but a follow-up step (attaching it to the SIP trunk) failed.
    warning: str | None = None


class NumberProvider(ABC):
    key: str
    label: str
    # Field names (from the Super Admin's sa_telephony_providers row for this carrier) this adapter cannot work without.
    # missing_config()'s default implementation checks these against `creds`; a carrier whose fields are all optional, or
    # that overrides missing_config() itself (none currently do), can leave this empty.
    required_fields: tuple[str, ...] = ()

    def __init__(self, creds: dict[str, str] | None = None):
        # The field values the Super Admin saved for this carrier (app/services/telephony_resolver.py), e.g. for Twilio
        # {"account_sid": "...", "auth_token": "...", "sip_trunk_sid": "..."}. Empty when the carrier has no row, no
        # credentials, or is switched off - missing_config() then reports every required field as missing.
        self.creds = creds or {}

    def missing_config(self) -> list[str]:
        """Names of the fields still unset on the Super Admin's Telephony Providers screen; empty when the carrier is
        ready to use. Default: every name in `required_fields` not present (non-empty) in `creds`."""
        return [name for name in self.required_fields if not self.creds.get(name)]

    @abstractmethod
    async def list_countries(self) -> list[Country]: ...

    @abstractmethod
    async def search(self, country: str, query: str | None, limit: int) -> list[AvailableNumber]: ...

    @abstractmethod
    async def purchase(self, number: str) -> PurchaseResult: ...

    async def number_statuses(self) -> dict[str, "NumberStatus"]:
        """What the carrier says about each number this account owns, keyed by E.164 number. A carrier that has not
        mapped its own fields yet keeps this default (nothing known), which shows nothing and blocks nothing."""
        return {}

    async def attach_inbound(self, number: str) -> str | None:
        """Makes sure the carrier sends calls for `number` to LiveKit (used when the number is mapped for inbound
        calls, so numbers bought earlier or added by hand work too). Safe to repeat. Returns a short warning for the
        user when it could not be confirmed, else None. Carriers with nothing to do keep this default."""
        return None

    def require_config(self) -> None:
        missing = self.missing_config()
        if missing:
            raise ProviderNotConfigured(
                f"{self.label} isn't configured — set {', '.join(missing)} in the backend .env."
            )


def to_float(value: object) -> float | None:
    try:
        return float(value) if value is not None and value != "" else None
    except (TypeError, ValueError):
        return None


def error_message(response: httpx.Response, fallback: str) -> str:
    """Best-effort human message out of a carrier's error body (each uses a different shape)."""
    try:
        body = response.json()
    except ValueError:
        return f"{fallback} (HTTP {response.status_code})"
    if isinstance(body, dict):
        for key in ("message", "detail", "error", "error_message"):
            value = body.get(key)
            if isinstance(value, str) and value:
                return value
            if isinstance(value, dict) and isinstance(value.get("message"), str):
                return value["message"]
    return f"{fallback} (HTTP {response.status_code})"
