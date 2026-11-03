"""Twilio — international numbers. Uses Twilio's REST API directly (no SDK dependency):
  - Available Phone Numbers  (.../Accounts/{sid}/AvailablePhoneNumbers/{ISO}/{Local|Mobile|TollFree})
  - Pricing API v1           (pricing.twilio.com/v1/PhoneNumbers/Countries/{ISO}) — monthly cost
  - IncomingPhoneNumbers     (POST — this is the actual purchase, and it bills the account)
  - Elastic SIP Trunking     (trunking.twilio.com/v1/Trunks/{sid}/PhoneNumbers) — optional attach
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

logger = logging.getLogger("number_providers.twilio")

API = "https://api.twilio.com/2010-04-01"
PRICING = "https://pricing.twilio.com/v1/PhoneNumbers/Countries"
TRUNKING = "https://trunking.twilio.com/v1/Trunks"
TIMEOUT = httpx.Timeout(25.0)

# Twilio's number-type path segment -> the label its Pricing API uses for the same type.
NUMBER_TYPES = {"Local": "local", "Mobile": "mobile", "TollFree": "toll free"}


class TwilioProvider(NumberProvider):
    key = "twilio"
    label = "Twilio"

    def missing_config(self) -> list[str]:
        return [
            name
            for name, value in (("TWILIO_ACCOUNT_SID", settings.twilio_account_sid), ("TWILIO_AUTH_TOKEN", settings.twilio_auth_token))
            if not value
        ]

    def _auth(self) -> tuple[str, str]:
        return (settings.twilio_account_sid or "", settings.twilio_auth_token or "")

    async def list_countries(self) -> list[Country]:
        self.require_config()
        async with httpx.AsyncClient(timeout=TIMEOUT, auth=self._auth()) as client:
            try:
                r = await client.get(f"{API}/Accounts/{settings.twilio_account_sid}/AvailablePhoneNumbers.json", params={"PageSize": 250})
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Twilio: {e}") from e
        if r.status_code >= 400:
            raise NumberProviderError(error_message(r, "Twilio couldn't list countries"))
        countries = [Country(code=c["country_code"], name=c["country"]) for c in r.json().get("countries", [])]
        return sorted(countries, key=lambda c: c.name)

    async def _prices(self, client: httpx.AsyncClient, country: str) -> tuple[dict[str, float], str | None]:
        """Monthly price per number type for a country. Best-effort: a missing price is shown as
        "price on purchase" rather than failing the whole search."""
        try:
            r = await client.get(f"{PRICING}/{country}")
            if r.status_code >= 400:
                return {}, None
            body = r.json()
            prices = {
                p["number_type"]: to_float(p.get("current_price") or p.get("base_price"))
                for p in body.get("phone_number_prices", [])
                if to_float(p.get("current_price") or p.get("base_price")) is not None
            }
            return prices, body.get("price_unit")
        except (httpx.HTTPError, ValueError, KeyError):
            return {}, None

    async def search(self, country: str, query: str | None, limit: int) -> list[AvailableNumber]:
        self.require_config()
        digits = "".join(ch for ch in (query or "") if ch.isdigit())
        results: list[AvailableNumber] = []
        async with httpx.AsyncClient(timeout=TIMEOUT, auth=self._auth()) as client:
            prices, currency = await self._prices(client, country)
            for twilio_type, price_label in NUMBER_TYPES.items():
                if len(results) >= limit:
                    break
                params: dict[str, str | int] = {"PageSize": limit - len(results), "VoiceEnabled": "true"}
                if digits:
                    params["Contains"] = digits
                try:
                    r = await client.get(
                        f"{API}/Accounts/{settings.twilio_account_sid}/AvailablePhoneNumbers/{country}/{twilio_type}.json",
                        params=params,
                    )
                except httpx.HTTPError as e:
                    raise NumberProviderError(f"Couldn't reach Twilio: {e}") from e
                if r.status_code == 404:
                    continue  # this country has no numbers of this type — normal, not an error
                if r.status_code >= 400:
                    raise NumberProviderError(error_message(r, "Twilio couldn't search numbers"))
                for n in r.json().get("available_phone_numbers", []):
                    results.append(
                        AvailableNumber(
                            number=n["phone_number"],
                            country=n.get("iso_country") or country,
                            region=n.get("region"),
                            locality=n.get("locality"),
                            number_type=price_label,
                            monthly_fee=prices.get(price_label),
                            currency=currency,
                            needs_verification=(n.get("address_requirements") or "none") != "none",
                        )
                    )
        return results[:limit]

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        async with httpx.AsyncClient(timeout=TIMEOUT, auth=self._auth()) as client:
            try:
                r = await client.post(
                    f"{API}/Accounts/{settings.twilio_account_sid}/IncomingPhoneNumbers.json", data={"PhoneNumber": number}
                )
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Twilio: {e}") from e
            if r.status_code >= 400:
                raise NumberProviderError(error_message(r, "Twilio couldn't buy this number"))
            sid = r.json().get("sid")
            logger.info("TWILIO_NUMBER_PURCHASED number=%s sid=%s", number, sid)

            warning = None
            if settings.twilio_sip_trunk_sid and sid:
                try:
                    a = await client.post(f"{TRUNKING}/{settings.twilio_sip_trunk_sid}/PhoneNumbers", data={"PhoneNumberSid": sid})
                    if a.status_code >= 400:
                        warning = error_message(a, "Bought, but adding it to your Twilio SIP trunk failed")
                except httpx.HTTPError as e:
                    warning = f"Bought, but adding it to your Twilio SIP trunk failed: {e}"
                if warning:
                    logger.error("TWILIO_NUMBER_TRUNK_ATTACH_FAILED number=%s sid=%s warning=%s", number, sid, warning)
        return PurchaseResult(number=number, provider_ref=sid, warning=warning)
