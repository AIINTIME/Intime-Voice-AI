"""Vobiz (Indian numbers only). Endpoints per Vobiz's published phone-number API skill
(github.com/vobiz-ai/Vobiz-MCP-Server, skills/vobiz-phone-numbers) — that file doesn't document the
inventory response schema, so the parsing below accepts the field names its "list owned numbers"
response uses (e164/monthly_fee/setup_fee/currency/region) and a few likely aliases.
"""

import logging
from urllib.parse import quote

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

logger = logging.getLogger("number_providers.vobiz")

BASE_URL = "https://api.vobiz.ai/api/v1"
TIMEOUT = httpx.Timeout(20.0)


class VobizProvider(NumberProvider):
    key = "vobiz"
    label = "Vobiz"

    def missing_config(self) -> list[str]:
        return [
            name
            for name, value in (("VOBIZ_AUTH_ID", settings.vobiz_auth_id), ("VOBIZ_AUTH_TOKEN", settings.vobiz_auth_token))
            if not value
        ]

    def _headers(self) -> dict[str, str]:
        return {"X-Auth-ID": settings.vobiz_auth_id or "", "X-Auth-Token": settings.vobiz_auth_token or ""}

    async def list_countries(self) -> list[Country]:
        return [Country(code="IN", name="India")]

    async def search(self, country: str, query: str | None, limit: int) -> list[AvailableNumber]:
        self.require_config()
        params: dict[str, str | int] = {"country": country, "per_page": min(limit, 100)}
        if query:
            params["search"] = query
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            try:
                r = await client.get(
                    f"{BASE_URL}/Account/{settings.vobiz_auth_id}/inventory/numbers", params=params, headers=self._headers()
                )
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Vobiz: {e}") from e
        if r.status_code >= 400:
            raise NumberProviderError(error_message(r, "Vobiz couldn't list available numbers"))

        body = r.json()
        items = body if isinstance(body, list) else (body.get("items") or body.get("data") or body.get("numbers") or [])
        results = []
        for it in items:
            number = it.get("e164") or it.get("phone_number") or it.get("number")
            if not number:
                continue
            results.append(
                AvailableNumber(
                    number=number,
                    country=it.get("country") or country,
                    region=it.get("region"),
                    locality=it.get("city") or it.get("locality"),
                    monthly_fee=to_float(it.get("monthly_fee")),
                    setup_fee=to_float(it.get("setup_fee")),
                    currency=it.get("currency") or "INR",
                    needs_verification=bool(it.get("aadhaar_verification_required")),
                )
            )
        return results[:limit]

    async def attach_inbound(self, number: str) -> str | None:
        """Vobiz: the number must be attached to the inbound trunk group (VOBIZ_TRUNK_GROUP_ID) whose destination is
        LiveKit. Already attached -> nothing to do; otherwise attach it now."""
        if not (settings.vobiz_auth_id and settings.vobiz_auth_token):
            return None
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                r = await client.get(f"{BASE_URL}/Account/{settings.vobiz_auth_id}/numbers", headers=self._headers())
                if r.status_code < 400:
                    body = r.json()
                    items = body if isinstance(body, list) else (body.get("items") or body.get("data") or [])
                    for it in items:
                        if (it.get("e164") or it.get("phone_number") or it.get("number")) == number and it.get("trunk_group_id"):
                            return None  # already attached to a Vobiz trunk group
                if not settings.vobiz_trunk_group_id:
                    return (
                        f"{number} isn't attached to a Vobiz trunk, and VOBIZ_TRUNK_GROUP_ID isn't set on the server, "
                        "so inbound calls won't reach LiveKit. Set it, or attach the number to your inbound trunk in Vobiz."
                    )
                a = await client.post(
                    f"{BASE_URL}/Account/{settings.vobiz_auth_id}/numbers/{quote(number, safe='')}/assign",
                    json={"trunk_group_id": settings.vobiz_trunk_group_id},
                    headers=self._headers(),
                )
                if a.status_code >= 400:
                    return error_message(a, f"Couldn't attach {number} to your Vobiz trunk")
                logger.info("VOBIZ_NUMBER_ATTACHED number=%s", number)
                return None
        except (httpx.HTTPError, ValueError) as e:
            return f"Couldn't check or attach {number} on Vobiz: {e}"

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            try:
                r = await client.post(
                    f"{BASE_URL}/Account/{settings.vobiz_auth_id}/numbers/purchase-from-inventory",
                    json={"e164": number},
                    headers=self._headers(),
                )
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach Vobiz: {e}") from e
            if r.status_code >= 400:
                raise NumberProviderError(error_message(r, "Vobiz couldn't buy this number"))
            logger.info("VOBIZ_NUMBER_PURCHASED number=%s", number)

            warning = None
            if settings.vobiz_trunk_group_id:
                try:
                    a = await client.post(
                        f"{BASE_URL}/Account/{settings.vobiz_auth_id}/numbers/{quote(number, safe='')}/assign",
                        json={"trunk_group_id": settings.vobiz_trunk_group_id},
                        headers=self._headers(),
                    )
                    if a.status_code >= 400:
                        warning = error_message(a, "Bought, but attaching it to your Vobiz trunk failed")
                except httpx.HTTPError as e:
                    warning = f"Bought, but attaching it to your Vobiz trunk failed: {e}"
                if warning:
                    logger.error("VOBIZ_NUMBER_ASSIGN_FAILED number=%s warning=%s", number, warning)
        return PurchaseResult(number=number, warning=warning)
