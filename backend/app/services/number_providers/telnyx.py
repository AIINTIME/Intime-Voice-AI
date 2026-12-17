"""Telnyx — international numbers. Uses Telnyx's REST API v2 directly (no SDK dependency):
  - Available Phone Numbers  (GET  /v2/available_phone_numbers)                       — search
  - Number Orders            (POST /v2/number_orders)                                 — the actual purchase, bills the account
  - Phone Numbers            (GET  /v2/phone_numbers, PATCH /v2/phone_numbers/{id})   — set connection_id, used for inbound attach

Credentials (api_key, optional connection_id, optional messaging_profile_id) come from the Super Admin's sa_telephony_providers
row for "telnyx" (see NumberProvider.__init__ / app/services/telephony_resolver.py), never from this server's own .env.

[TO CONFIRM against a live account]: this has not been exercised against a real Telnyx account yet. The endpoints and request
shapes follow Telnyx's published v2 API docs (developers.telnyx.com), parsed defensively (same stance as avoxi.py/vobiz.py
take with their own carriers' response shapes) — a field name that turns out wrong shows up as "no numbers found" or a clear
carrier error, never a crash, but should be checked against a real search/order the first time this carrier is switched on.
Two things in particular: the digits search uses `filter[phone_number][starts_with]` (documented), and the numbers it matches
include the country code, so a short query such as an area code may need the "+1312" form; and `needs_verification` reads
`requirements_met` / `requirement_group_id`, which are not confirmed on the search response (absent = no flag, harmless).
Telnyx has no "list every country we sell in" endpoint, so list_countries() returns a maintained, not carrier-verified, list of
countries commonly available for Telnyx voice numbers.
"""

import logging

import httpx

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

# No list-countries endpoint exists on Telnyx's API: a maintained list of countries it commonly sells voice numbers in.
# [TO CONFIRM against Telnyx's coverage list]. A country missing here can be added in one line.
COUNTRIES = {
    "AU": "Australia", "AT": "Austria", "BE": "Belgium", "BR": "Brazil", "CA": "Canada", "DK": "Denmark",
    "FI": "Finland", "FR": "France", "DE": "Germany", "HK": "Hong Kong", "IE": "Ireland", "IL": "Israel",
    "IT": "Italy", "MX": "Mexico", "NL": "Netherlands", "NZ": "New Zealand", "NO": "Norway", "PL": "Poland",
    "PT": "Portugal", "SG": "Singapore", "ZA": "South Africa", "ES": "Spain", "SE": "Sweden", "CH": "Switzerland",
    "AE": "United Arab Emirates", "GB": "United Kingdom", "US": "United States",
}

_REJECTED = "Telnyx rejected the API key. Check the Telnyx API key in the Super Admin's Telephony Providers screen and that it may order numbers."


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


def _type_label(value: object) -> str | None:
    """Telnyx's phone_number_type ("local", "toll_free" / "toll-free", "mobile"...) as the label the pop-up shows."""
    text = _text(value)
    return text.replace("_", " ").replace("-", " ") if text else None


class TelnyxProvider(NumberProvider):
    key = "telnyx"
    label = "Telnyx"
    required_fields = ("api_key",)

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.creds.get('api_key') or ''}", "Accept": "application/json"}

    @staticmethod
    def _data(response: httpx.Response) -> list[dict]:
        """The `data` list of a Telnyx response (a single object is wrapped in a list). Anything else reads as empty."""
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
        if response.status_code in (401, 403):
            return _REJECTED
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
        country = country.upper()
        # `filter[country_code]` is required on every Telnyx search (a nested filter[phone_number][country_code] is not accepted).
        params: dict[str, str | int] = {
            "filter[country_code]": country,
            "filter[features][]": "voice",
            "filter[limit]": max(1, min(limit, 100)),
        }
        digits = "".join(ch for ch in (query or "") if ch.isdigit())
        if digits:
            params["filter[phone_number][starts_with]"] = digits
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.get(f"{API}/available_phone_numbers", params=params)
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Telnyx: {e}") from e
        if r.status_code == 404:
            return []  # no numbers for this country: normal, not an error
        if r.status_code >= 400:
            # 422 is NOT read as "no numbers": a filter Telnyx does not accept must show up as an error, not an empty list.
            raise NumberProviderError(self._detail(r, "Telnyx couldn't search numbers"))
        results: list[AvailableNumber] = []
        for item in self._data(r):
            number = item.get("phone_number")
            if not number:
                continue
            cost = item.get("cost_information") if isinstance(item.get("cost_information"), dict) else {}
            region, locality = _regions(item)
            results.append(
                AvailableNumber(
                    number=str(number),
                    country=_text(item.get("country_code")) or country,
                    region=region,
                    locality=locality,
                    number_type=_type_label(item.get("phone_number_type")),
                    monthly_fee=to_float(cost.get("monthly_cost")),
                    setup_fee=to_float(cost.get("upfront_cost")),
                    currency=_text(cost.get("currency")),
                    # Telnyx marks numbers whose country rules need a verified address or identity (field names [TO CONFIRM]).
                    needs_verification=bool(item.get("requirements_met") is False or item.get("requirement_group_id")),
                )
            )
        return results[:limit]

    async def _number_id(self, client: httpx.AsyncClient, number: str) -> tuple[str | None, str | None]:
        """(Telnyx id, connection_id) of a number this account owns, or (None, None). The number must match exactly."""
        r = await client.get(f"{API}/phone_numbers", params={"filter[phone_number]": number, "page[size]": 5})
        if r.status_code >= 400:
            raise NumberProviderError(self._detail(r, f"Couldn't look up {number} in your Telnyx account"))
        for item in self._data(r):
            if item.get("phone_number") == number and item.get("id"):
                return str(item["id"]), _text(item.get("connection_id"))
        return None, None

    async def attach_inbound(self, number: str) -> str | None:
        """Telnyx: the number must have its `connection_id` (the carrier's own field, a Telnyx Voice API connection pointed
        at LiveKit's SIP endpoint) set. Already set to the right one -> nothing to do; otherwise set it now. Safe to repeat."""
        if not self.creds.get("api_key"):
            return None  # Telnyx is not set up: there is nothing to attach, and nothing to warn about
        connection_id = self.creds.get("connection_id")
        if not connection_id:
            return f"No connection is set for Telnyx in the Super Admin's Telephony Providers screen, so inbound calls to {number} won't reach LiveKit."
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
                number_id, current = await self._number_id(client, number)
                if number_id is None:
                    return f"{number} isn't in your Telnyx account, so it can't be connected."
                if current == connection_id:
                    return None  # already on the right connection
                a = await client.patch(f"{API}/phone_numbers/{number_id}", json={"connection_id": connection_id})
                if a.status_code >= 400:
                    return self._detail(a, f"Couldn't connect {number} on Telnyx")
                logger.info("TELNYX_NUMBER_ATTACHED number=%s id=%s", number, number_id)
                return None
        except NumberProviderError as e:
            return e.message
        except (httpx.HTTPError, ValueError, KeyError) as e:
            return f"Couldn't check or connect {number} on Telnyx: {e}"

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        connection_id = self.creds.get("connection_id")
        body: dict = {"phone_numbers": [{"phone_number": number}]}
        if connection_id:
            body["connection_id"] = connection_id
        if self.creds.get("messaging_profile_id"):
            body["messaging_profile_id"] = self.creds["messaging_profile_id"]
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.post(f"{API}/number_orders", json=body)
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Telnyx: {e}") from e
        if r.status_code >= 400:
            raise NumberProviderError(self._detail(r, "Telnyx couldn't buy this number"))
        order = (self._data(r) or [{}])[0]
        order_id = _text(order.get("id"))
        logger.info("TELNYX_NUMBER_PURCHASED number=%s order_id=%s status=%s", number, order_id, order.get("status"))

        warnings: list[str] = []
        if not connection_id:
            warnings.append(
                "No connection is set for Telnyx in the Super Admin's Telephony Providers screen, so this number is not pointed at LiveKit. "
                "Set one there, or attach the number to your SIP connection in Telnyx."
            )
        if order.get("requirements_met") is False:
            warnings.append("Telnyx needs documents or an address for this number; it will not activate until you add them in your Telnyx account.")
        elif order.get("status") in ("pending", None):
            warnings.append("Telnyx may take a little while to activate this number.")
        return PurchaseResult(number=number, provider_ref=order_id, warning=" ".join(warnings) or None)
