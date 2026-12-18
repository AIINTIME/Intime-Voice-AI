"""Twilio — international numbers. Uses Twilio's REST API directly (no SDK dependency):
  - Available Phone Numbers  (.../Accounts/{sid}/AvailablePhoneNumbers/{ISO}/{Local|Mobile|TollFree})
  - Pricing API v1           (pricing.twilio.com/v1/PhoneNumbers/Countries/{ISO}) — monthly cost
  - IncomingPhoneNumbers     (POST — this is the actual purchase, and it bills the account)
  - Elastic SIP Trunking     (trunking.twilio.com/v1/Trunks/{sid}/PhoneNumbers) — optional attach

Credentials (account_sid, auth_token, optional sip_trunk_sid) come from the Super Admin's sa_telephony_providers row for
"twilio" (see NumberProvider.__init__ / app/services/telephony_resolver.py), never from this server's own .env.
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
    required_fields = ("account_sid", "auth_token")

    def _account_sid(self) -> str:
        return self.creds.get("account_sid") or ""

    def _auth(self) -> tuple[str, str]:
        return (self.creds.get("account_sid") or "", self.creds.get("auth_token") or "")

    async def list_countries(self) -> list[Country]:
        self.require_config()
        async with httpx.AsyncClient(timeout=TIMEOUT, auth=self._auth()) as client:
            try:
                r = await client.get(f"{API}/Accounts/{self._account_sid()}/AvailablePhoneNumbers.json", params={"PageSize": 250})
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Twilio: {e}") from e
        if r.status_code >= 400:
            raise NumberProviderError(error_message(r, "Twilio couldn't list countries"))
        countries = [Country(code=c["country_code"], name=c["country"]) for c in r.json().get("countries") or []]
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
                for p in body.get("phone_number_prices") or []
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
                        f"{API}/Accounts/{self._account_sid()}/AvailablePhoneNumbers/{country}/{twilio_type}.json",
                        params=params,
                    )
                except httpx.HTTPError as e:
                    raise NumberProviderError(f"Couldn't reach Twilio: {e}") from e
                if r.status_code == 404:
                    continue  # this country has no numbers of this type — normal, not an error
                if r.status_code >= 400:
                    raise NumberProviderError(error_message(r, "Twilio couldn't search numbers"))
                for n in r.json().get("available_phone_numbers") or []:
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

    async def attach_inbound(self, number: str) -> str | None:
        """Twilio: the number must be on the Elastic SIP Trunk (the carrier's own `sip_trunk_sid` field) whose origination
        URI is LiveKit. Already on it -> nothing to do; otherwise add it now."""
        account_sid, auth_token = self.creds.get("account_sid"), self.creds.get("auth_token")
        if not (account_sid and auth_token):
            return None
        sip_trunk_sid = self.creds.get("sip_trunk_sid")
        if not sip_trunk_sid:
            return f"No SIP trunk is set for Twilio in the Super Admin's Telephony Providers screen, so inbound calls to {number} won't reach LiveKit."
        trunk = f"{TRUNKING}/{sip_trunk_sid}/PhoneNumbers"
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT, auth=self._auth()) as client:
                r = await client.get(trunk, params={"PageSize": 1000})
                if r.status_code < 400 and any(p.get("phone_number") == number for p in r.json().get("phone_numbers") or []):
                    return None  # already on the trunk
                found = await client.get(
                    f"{API}/Accounts/{account_sid}/IncomingPhoneNumbers.json", params={"PhoneNumber": number}
                )
                if found.status_code >= 400:
                    return error_message(found, f"Couldn't look up {number} in your Twilio account")
                sids = [p.get("sid") for p in found.json().get("incoming_phone_numbers") or [] if p.get("sid")]
                if not sids:
                    return f"{number} isn't in your Twilio account, so it can't be added to the SIP trunk."
                a = await client.post(trunk, data={"PhoneNumberSid": sids[0]})
                if a.status_code >= 400:
                    return error_message(a, f"Couldn't add {number} to your Twilio SIP trunk")
                logger.info("TWILIO_NUMBER_ATTACHED number=%s sid=%s", number, sids[0])
                return None
        except (httpx.HTTPError, ValueError) as e:
            return f"Couldn't check or add {number} on Twilio: {e}"

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        sip_trunk_sid = self.creds.get("sip_trunk_sid")
        async with httpx.AsyncClient(timeout=TIMEOUT, auth=self._auth()) as client:
            try:
                r = await client.post(
                    f"{API}/Accounts/{self._account_sid()}/IncomingPhoneNumbers.json", data={"PhoneNumber": number}
                )
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Twilio: {e}") from e
            if r.status_code >= 400:
                raise NumberProviderError(error_message(r, "Twilio couldn't buy this number"))
            sid = r.json().get("sid")
            logger.info("TWILIO_NUMBER_PURCHASED number=%s sid=%s", number, sid)

            warning = None
            if sip_trunk_sid and sid:
                try:
                    a = await client.post(f"{TRUNKING}/{sip_trunk_sid}/PhoneNumbers", data={"PhoneNumberSid": sid})
                    if a.status_code >= 400:
                        warning = error_message(a, "Bought, but adding it to your Twilio SIP trunk failed")
                except httpx.HTTPError as e:
                    warning = f"Bought, but adding it to your Twilio SIP trunk failed: {e}"
                if warning:
                    logger.error("TWILIO_NUMBER_TRUNK_ATTACH_FAILED number=%s sid=%s warning=%s", number, sid, warning)
        return PurchaseResult(number=number, provider_ref=sid, warning=warning)
