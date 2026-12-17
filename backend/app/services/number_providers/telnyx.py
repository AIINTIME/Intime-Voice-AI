"""Telnyx - international numbers. Uses Telnyx's v2 REST API directly (plain httpx, no SDK), base https://api.telnyx.com/v2,
`Authorization: Bearer <API key>`:

  GET   /available_phone_numbers   (filter[country_code], filter[phone_number_type], filter[contains], filter[limit])
  POST  /number_orders             (the actual purchase; it bills the account)
  GET   /phone_numbers             (numbers this account owns; used to find a number's id)
  PATCH /phone_numbers/{id}        (sets connection_id: the Telnyx SIP connection that sends calls to LiveKit)

NOT yet verified against the live API (needs a Telnyx key). Field names follow Telnyx's public v2 docs as remembered
[TO CONFIRM at developers.telnyx.com]: check the available-numbers response (region_information, cost_information),
the number-order body, and the PATCH body the first time this runs with a real account. A wrong field name shows up as
an empty search or a warning, not a crash.

What this adapter does NOT do: create the Telnyx SIP connection, upload identity or address documents some countries
need, or map Telnyx status fields (number_statuses keeps the default: nothing known, nothing blocked). Calls from a
Telnyx number go out through its own LiveKit outbound trunk (LIVEKIT_OUTBOUND_TRUNK_IDS={"telnyx": "ST_..."}).
"""

import logging

import httpx

from app.config import settings
from app.services.number_providers.base import (
    AvailableNumber,
    Country,
    NumberProvider,
    NumberProviderError,
    PurchaseResult,
    error_message,
    to_float,
)

logger = logging.getLogger("number_providers.telnyx")

API = "https://api.telnyx.com/v2"
TIMEOUT = httpx.Timeout(25.0)

# Telnyx's number-type filter value -> the label the pop-up shows.
NUMBER_TYPES = {"local": "local", "mobile": "mobile", "toll_free": "toll free"}

# Telnyx has no plain "list countries" call that this adapter relies on, so the pop-up gets this fixed list of common
# markets. A country missing here can be added in one line. [TO CONFIRM against Telnyx's coverage list]
COUNTRIES = {
    "AU": "Australia", "AT": "Austria", "BE": "Belgium", "BR": "Brazil", "CA": "Canada", "DK": "Denmark",
    "FI": "Finland", "FR": "France", "DE": "Germany", "HK": "Hong Kong", "IE": "Ireland", "IL": "Israel",
    "IT": "Italy", "MX": "Mexico", "NL": "Netherlands", "NZ": "New Zealand", "NO": "Norway", "PL": "Poland",
    "PT": "Portugal", "SG": "Singapore", "ZA": "South Africa", "ES": "Spain", "SE": "Sweden", "CH": "Switzerland",
    "AE": "United Arab Emirates", "GB": "United Kingdom", "US": "United States",
}


def _text(value: object) -> str | None:
    return str(value) if value not in (None, "") else None


def _regions(item: dict) -> tuple[str | None, str | None]:
    """(region, locality) out of Telnyx's region_information list of {region_type, region_name}."""
    region = locality = None
    for r in item.get("region_information") or []:
        if not isinstance(r, dict):
            continue
        kind, name = r.get("region_type"), _text(r.get("region_name"))
        if kind in ("state", "province") and region is None:
            region = name
        elif kind in ("rate_center", "location", "city") and locality is None:
            locality = name
    return region, locality


class TelnyxProvider(NumberProvider):
    key = "telnyx"
    label = "Telnyx"

    def missing_config(self) -> list[str]:
        return [name for name, value in (("TELNYX_API_KEY", settings.telnyx_api_key),) if not value]

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {settings.telnyx_api_key or ''}", "Accept": "application/json"}

    @staticmethod
    def _check(response: httpx.Response, fallback: str) -> None:
        if response.status_code in (401, 403):
            raise NumberProviderError("Telnyx rejected the API key. Check TELNYX_API_KEY and that it may order numbers.")
        if response.status_code >= 400:
            raise NumberProviderError(error_message(response, fallback))

    @staticmethod
    def _data(response: httpx.Response) -> list[dict]:
        """The `data` list of a Telnyx response (a single object is wrapped in a list)."""
        try:
            body = response.json()
        except ValueError:
            return []
        data = body.get("data") if isinstance(body, dict) else None
        if isinstance(data, dict):
            return [data]
        return [d for d in data or [] if isinstance(d, dict)]

    @staticmethod
    def _detail(response: httpx.Response, fallback: str) -> str:
        """Telnyx errors look like {"errors": [{"title": ..., "detail": ...}]}; fall back to the shared parser."""
        try:
            errors = response.json().get("errors")
        except (ValueError, AttributeError):
            errors = None
        if isinstance(errors, list) and errors and isinstance(errors[0], dict):
            text = errors[0].get("detail") or errors[0].get("title")
            if isinstance(text, str) and text:
                return text
        return error_message(response, fallback)

    async def list_countries(self) -> list[Country]:
        self.require_config()
        return sorted((Country(code=c, name=n) for c, n in COUNTRIES.items()), key=lambda c: c.name)

    async def search(self, country: str, query: str | None, limit: int) -> list[AvailableNumber]:
        self.require_config()
        digits = "".join(ch for ch in (query or "") if ch.isdigit())
        results: list[AvailableNumber] = []
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            for telnyx_type, label in NUMBER_TYPES.items():
                if len(results) >= limit:
                    break
                params: dict[str, str | int] = {
                    "filter[country_code]": country.upper(),
                    "filter[phone_number_type]": telnyx_type,
                    "filter[features][]": "voice",
                    "filter[limit]": limit - len(results),
                }
                if digits:
                    params["filter[phone_number][contains]"] = digits
                try:
                    r = await client.get(f"{API}/available_phone_numbers", params=params)
                except httpx.HTTPError as e:
                    raise NumberProviderError(f"Couldn't reach Telnyx: {e}") from e
                if r.status_code in (404, 422):
                    continue  # this country has no numbers of this type: normal, not an error
                if r.status_code in (401, 403):
                    self._check(r, "Telnyx couldn't search numbers")
                if r.status_code >= 400:
                    raise NumberProviderError(self._detail(r, "Telnyx couldn't search numbers"))
                for item in self._data(r):
                    number = item.get("phone_number")
                    if not number:
                        continue
                    cost = item.get("cost_information") if isinstance(item.get("cost_information"), dict) else {}
                    region, locality = _regions(item)
                    results.append(
                        AvailableNumber(
                            number=str(number),
                            country=country.upper(),
                            region=region,
                            locality=locality,
                            number_type=label,
                            monthly_fee=to_float(cost.get("monthly_cost")),
                            setup_fee=to_float(cost.get("upfront_cost")),
                            currency=_text(cost.get("currency")),
                            # Telnyx marks numbers whose country rules need a verified address or identity.
                            needs_verification=bool(item.get("requirements_met") is False or item.get("requirement_group_id")),
                        )
                    )
        return results[:limit]

    async def _number_id(self, client: httpx.AsyncClient, number: str) -> tuple[str | None, str | None]:
        """(Telnyx id, connection_id) of a number this account owns, or (None, None)."""
        r = await client.get(f"{API}/phone_numbers", params={"filter[phone_number]": number, "page[size]": 5})
        self._check(r, f"Couldn't look up {number} in your Telnyx account")
        for item in self._data(r):
            if item.get("phone_number") == number and item.get("id"):
                return str(item["id"]), _text(item.get("connection_id"))
        return None, None

    async def attach_inbound(self, number: str) -> str | None:
        """Telnyx: the number must sit on the SIP connection (TELNYX_CONNECTION_ID) whose destination is LiveKit.
        Already on it -> nothing to do; otherwise set it now. Safe to repeat."""
        if not settings.telnyx_api_key:
            return None
        if not settings.telnyx_connection_id:
            return f"TELNYX_CONNECTION_ID isn't set on the server, so inbound calls to {number} won't reach LiveKit."
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
                number_id, current = await self._number_id(client, number)
                if number_id is None:
                    return f"{number} isn't in your Telnyx account, so it can't be pointed at the SIP connection."
                if current == settings.telnyx_connection_id:
                    return None  # already on the connection
                p = await client.patch(
                    f"{API}/phone_numbers/{number_id}", json={"connection_id": settings.telnyx_connection_id}
                )
                if p.status_code >= 400:
                    return self._detail(p, f"Couldn't point {number} at your Telnyx SIP connection")
                logger.info("TELNYX_NUMBER_ATTACHED number=%s id=%s", number, number_id)
                return None
        except NumberProviderError as e:
            return e.message
        except (httpx.HTTPError, ValueError) as e:
            return f"Couldn't check or update {number} on Telnyx: {e}"

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        body: dict = {"phone_numbers": [{"phone_number": number}]}
        if settings.telnyx_connection_id:
            body["connection_id"] = settings.telnyx_connection_id
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.post(f"{API}/number_orders", json=body)
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Telnyx: {e}") from e
        if r.status_code in (401, 403):
            self._check(r, "Telnyx couldn't buy this number")
        if r.status_code >= 400:
            raise NumberProviderError(self._detail(r, "Telnyx couldn't buy this number"))
        order = (self._data(r) or [{}])[0]
        order_id = _text(order.get("id"))
        logger.info("TELNYX_NUMBER_ORDERED number=%s order=%s status=%s", number, order_id, order.get("status"))

        warnings: list[str] = []
        if not settings.telnyx_connection_id:
            warnings.append(
                "TELNYX_CONNECTION_ID isn't set, so this number isn't pointed at LiveKit. Set it, or attach the number to your SIP connection in Telnyx."
            )
        if order.get("requirements_met") is False:
            warnings.append("Telnyx needs documents or an address for this number; it will not activate until you add them in your Telnyx account.")
        elif order.get("status") in ("pending", None):
            warnings.append("Telnyx may take a little while to activate this number.")
        return PurchaseResult(number=number, provider_ref=order_id, warning=" ".join(warnings) or None)
