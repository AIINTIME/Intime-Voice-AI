"""Telnyx — international numbers. Uses Telnyx's REST API v2 directly (no SDK dependency):
  - Available Phone Numbers  (GET  /v2/available_phone_numbers)                       — search
  - Number Orders            (POST /v2/number_orders)                                 — the actual purchase, bills the account
  - Phone Numbers            (PATCH /v2/phone_numbers/{id})                           — set connection_id, used for inbound attach

Credentials (api_key, optional connection_id, optional messaging_profile_id) come from the Super Admin's sa_telephony_providers
row for "telnyx" (see NumberProvider.__init__ / app/services/telephony_resolver.py), never from this server's own .env.

[TO CONFIRM against a live account]: this has not been exercised against a real Telnyx account yet. The endpoints and request
shapes below follow Telnyx's published v2 API docs (developers.telnyx.com), parsed defensively (same stance as avoxi.py/vobiz.py
take with their own carriers' undocumented response shapes) — a field name that turns out wrong shows up as "no numbers found" or
a clear carrier error, never a crash, but should be checked against a real search/order the first time this carrier is switched on.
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
COUNTRIES = (
    ("US", "United States"), ("CA", "Canada"), ("GB", "United Kingdom"), ("AU", "Australia"), ("DE", "Germany"),
    ("FR", "France"), ("ES", "Spain"), ("NL", "Netherlands"), ("SE", "Sweden"), ("IE", "Ireland"), ("PL", "Poland"),
    ("MX", "Mexico"), ("BR", "Brazil"), ("NZ", "New Zealand"), ("PT", "Portugal"), ("AT", "Austria"), ("BE", "Belgium"),
)


class TelnyxProvider(NumberProvider):
    key = "telnyx"
    label = "Telnyx"
    required_fields = ("api_key",)

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.creds.get('api_key') or ''}", "Accept": "application/json"}

    async def list_countries(self) -> list[Country]:
        self.require_config()
        return sorted((Country(code=c, name=n) for c, n in COUNTRIES), key=lambda c: c.name)

    async def search(self, country: str, query: str | None, limit: int) -> list[AvailableNumber]:
        self.require_config()
        params: dict[str, str | int] = {
            "filter[phone_number][country_code]": country,
            "filter[features][]": "voice",
            "filter[limit]": min(limit, 100),
        }
        if query:
            digits = "".join(ch for ch in query if ch.isdigit())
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
            raise NumberProviderError(error_message(r, "Telnyx couldn't search numbers"))
        results: list[AvailableNumber] = []
        for item in r.json().get("data") or []:
            number = item.get("phone_number")
            if not number:
                continue
            cost = item.get("cost_information") or {}
            region = item.get("region_information") or []
            locality = next((rg.get("region_name") for rg in region if isinstance(rg, dict) and rg.get("region_type") == "rate_center"), None)
            results.append(
                AvailableNumber(
                    number=number,
                    country=item.get("country_code") or country,
                    locality=locality,
                    number_type=item.get("phone_number_type"),
                    monthly_fee=to_float(cost.get("monthly_cost")),
                    setup_fee=to_float(cost.get("upfront_cost")),
                    currency=cost.get("currency"),
                )
            )
        return results[:limit]

    async def attach_inbound(self, number: str) -> str | None:
        """Telnyx: the number must have its `connection_id` (the carrier's own field, a Telnyx Voice API connection pointed
        at LiveKit's SIP endpoint) set. Already set to the right one -> nothing to do; otherwise set it now."""
        connection_id = self.creds.get("connection_id")
        if not connection_id:
            return f"No connection is set for Telnyx in the Super Admin's Telephony Providers screen, so inbound calls to {number} won't reach LiveKit."
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
                found = await client.get(f"{API}/phone_numbers", params={"filter[phone_number]": number})
                if found.status_code >= 400:
                    return error_message(found, f"Couldn't look up {number} in your Telnyx account")
                rows = found.json().get("data") or []
                if not rows:
                    return f"{number} isn't in your Telnyx account, so it can't be connected."
                row = rows[0]
                if row.get("connection_id") == connection_id:
                    return None  # already on the right connection
                a = await client.patch(f"{API}/phone_numbers/{row['id']}", json={"connection_id": connection_id})
                if a.status_code >= 400:
                    return error_message(a, f"Couldn't connect {number} on Telnyx")
                logger.info("TELNYX_NUMBER_ATTACHED number=%s connection_id=%s", number, connection_id)
                return None
        except (httpx.HTTPError, ValueError, KeyError) as e:
            return f"Couldn't check or connect {number} on Telnyx: {e}"

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        body: dict = {"phone_numbers": [{"phone_number": number}]}
        if self.creds.get("connection_id"):
            body["connection_id"] = self.creds["connection_id"]
        if self.creds.get("messaging_profile_id"):
            body["messaging_profile_id"] = self.creds["messaging_profile_id"]
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.post(f"{API}/number_orders", json=body)
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Telnyx: {e}") from e
        if r.status_code >= 400:
            raise NumberProviderError(error_message(r, "Telnyx couldn't buy this number"))
        data = r.json().get("data") or {}
        order_id = data.get("id")
        logger.info("TELNYX_NUMBER_PURCHASED number=%s order_id=%s", number, order_id)
        return PurchaseResult(number=number, provider_ref=order_id)
