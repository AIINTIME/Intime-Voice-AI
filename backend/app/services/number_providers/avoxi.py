"""AVOXI - international numbers (many countries). Endpoints per AVOXI's public provisioning API docs
(https://www.avoxi.com/api-docs/, read 2026-11-12), base https://genius.avoxi.com/api/v2:

  GET  /countries                  - countries AVOXI sells numbers in
  GET  /inventory/{country}        - numbers for sale (NOT reserved, and no prices in this response)
  GET  /products/{country}         - products with monthly_fee / setup_fee, grouped by number type and region
  POST /order                      - buys numbers; returns data.reference_id

The docs say requests use `Authorization: Bearer <token>` but not how a token is obtained, and they show no sample
response bodies for most calls, so the parsing below accepts the field names the docs list plus a few likely wrappers
and aliases. NOT yet verified against the live API (needs an AVOXI token): check the country codes (the Buy Numbers
pop-up needs 2-letter ISO codes) and the product/price shape the first time it is used with a real account.

What this adapter does NOT do: upload the documents some countries require, or point the bought number at LiveKit.
Routing is a rule in the AVOXI portal (destination = your LiveKit SIP URI), and the calls themselves go out through a
LiveKit outbound trunk for AVOXI (LIVEKIT_OUTBOUND_TRUNK_IDS={"avoxi": "ST_..."}).
"""

import logging
import time
import uuid
from collections.abc import Iterator
from typing import Any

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

logger = logging.getLogger("number_providers.avoxi")

TIMEOUT = httpx.Timeout(25.0)

# `purchase(number)` is only given the number, but AVOXI's order needs the country, number type, region and product the
# number was listed under. A provider instance lives for one request, so the details seen by `search` are kept here for
# a while (module level), keyed by number.
_DETAILS_TTL_S = 30 * 60
_details: dict[str, tuple[float, dict[str, Any]]] = {}


def _remember(number: str, details: dict[str, Any]) -> None:
    now = time.monotonic()
    for stale in [n for n, (exp, _) in _details.items() if exp < now]:
        _details.pop(stale, None)
    _details[number] = (now + _DETAILS_TTL_S, details)


def _recall(number: str) -> dict[str, Any] | None:
    entry = _details.get(number)
    if entry is None or entry[0] < time.monotonic():
        _details.pop(number, None)
        return None
    return entry[1]


def _items(body: Any) -> list[dict]:
    """The list inside a response: a bare list, or under a wrapper key, possibly nested ({"data": {"items": [...]}})."""
    if isinstance(body, list):
        return [x for x in body if isinstance(x, dict)]
    if isinstance(body, dict):
        for key in ("items", "data", "numbers", "results", "countries", "products", "inventory"):
            value = body.get(key)
            if isinstance(value, (list, dict)):
                found = _items(value)
                if found:
                    return found
    return []


def _walk_products(node: Any, number_type: str | None = None, region: str | None = None) -> Iterator[tuple[str | None, str | None, dict]]:
    """Every product (a dict with a monthly_fee) with the number type / region of the group it sits in. The docs say products are
    grouped by number type and region, but not how, so this follows whatever nesting there is."""
    if isinstance(node, list):
        for child in node:
            yield from _walk_products(child, number_type, region)
    elif isinstance(node, dict):
        nt = _text(node.get("number_type")) or number_type
        rg = _text(node.get("region")) or region
        if "monthly_fee" in node:
            yield nt, rg, node
        for value in node.values():
            if isinstance(value, (list, dict)):
                yield from _walk_products(value, nt, rg)


def _text(value: Any) -> str | None:
    if isinstance(value, dict):
        value = value.get("name") or value.get("id")
    return str(value) if value not in (None, "") else None


def _cheapest(products: list[tuple[str | None, str | None, dict]], number_type: str | None, region: str | None) -> dict | None:
    """The cheapest product for this number type and region, falling back to the number type alone, then to any."""
    for nt, rg in ((number_type, region), (number_type, None), (None, None)):
        pool = [
            p for pt, pr, p in products
            if (nt is None or pt == nt) and (rg is None or pr == rg) and to_float(p.get("monthly_fee")) is not None
        ]
        if pool:
            return min(pool, key=lambda p: to_float(p.get("monthly_fee")) or 0.0)
    return None


class AvoxiProvider(NumberProvider):
    key = "avoxi"
    label = "AVOXI"

    def missing_config(self) -> list[str]:
        return [
            name
            for name, value in (("AVOXI_API_TOKEN", settings.avoxi_api_token), ("AVOXI_CONTACT_NAME", settings.avoxi_contact_name))
            if not value
        ]

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {settings.avoxi_api_token or ''}", "Accept": "application/json"}

    def _url(self, path: str) -> str:
        return f"{settings.avoxi_base_url.rstrip('/')}/{path.lstrip('/')}"

    @staticmethod
    def _check(response: httpx.Response, fallback: str) -> None:
        if response.status_code in (401, 403):
            raise NumberProviderError("AVOXI rejected the API token. Check AVOXI_API_TOKEN and that the token may order numbers.")
        if response.status_code >= 400:
            raise NumberProviderError(error_message(response, fallback))

    async def list_countries(self) -> list[Country]:
        self.require_config()
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.get(self._url("/countries"))
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach AVOXI: {e}") from e
        self._check(r, "AVOXI couldn't list countries")
        countries: list[Country] = []
        for item in _items(r.json()):
            code = str(item.get("iso_code") or item.get("alpha2") or item.get("code") or item.get("id") or "").strip().upper()
            name = item.get("english_name") or item.get("name") or code
            # The pop-up and the search endpoint work with 2-letter ISO codes; anything else cannot be searched.
            if len(code) == 2 and code.isalpha():
                countries.append(Country(code=code, name=str(name)))
        if not countries:
            logger.warning("AVOXI_NO_ISO_COUNTRIES the /countries response had no 2-letter country codes")
        return sorted(countries, key=lambda c: c.name)

    async def _products(self, client: httpx.AsyncClient, country: str) -> list[tuple[str | None, str | None, dict]]:
        """Best-effort pricing: a missing price is shown as "price on purchase" rather than failing the search."""
        try:
            r = await client.get(self._url(f"/products/{country}"))
            if r.status_code >= 400:
                return []
            return list(_walk_products(r.json()))
        except (httpx.HTTPError, ValueError):
            return []

    async def search(self, country: str, query: str | None, limit: int) -> list[AvailableNumber]:
        self.require_config()
        digits = "".join(ch for ch in (query or "") if ch.isdigit())
        params: dict[str, str | int] = {"limit": min(limit, 100)}
        if digits:
            params["contains"] = digits
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.get(self._url(f"/inventory/{country}"), params=params)
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach AVOXI: {e}") from e
            if r.status_code == 404:
                return []  # no numbers for this country: normal, not an error
            self._check(r, "AVOXI couldn't list available numbers")
            inventory = _items(r.json())
            products = await self._products(client, country) if inventory else []

        results: list[AvailableNumber] = []
        for item in inventory:
            number = item.get("number_e164") or item.get("e164") or item.get("phone_number") or item.get("number")
            if not number:
                continue
            number_type, region = _text(item.get("number_type")), _text(item.get("region"))
            product = _cheapest(products, number_type, region)
            documents = [d for d in (item.get("required_documents") or []) if d]
            _remember(
                str(number),
                {
                    "country": _text(item.get("country")) or country,
                    "number_type": number_type,
                    "region": region,
                    "product_id": product.get("id") if product else None,
                    "documents": bool(documents),
                },
            )
            results.append(
                AvailableNumber(
                    number=str(number),
                    country=country,  # the 2-letter code that was searched; the order keeps AVOXI's own country value
                    region=region,
                    locality=_text(item.get("locality") or item.get("city")),
                    number_type=number_type,
                    monthly_fee=to_float(product.get("monthly_fee")) if product else None,
                    setup_fee=to_float(product.get("setup_fee")) if product else None,
                    currency=_text(product.get("currency")) if product else None,
                    needs_verification=bool(documents),
                )
            )
        return results[:limit]

    async def purchase(self, number: str) -> PurchaseResult:
        self.require_config()
        details = _recall(number)
        if details is None:
            raise NumberProviderError("Search for this number again, then buy it. AVOXI needs its details from a fresh search.")
        item: dict[str, Any] = {
            "number_e164": number,
            "country": details["country"],
            "number_type": details["number_type"],
            "region": details["region"],
            "product_id": details["product_id"],
            "quantity": 1,
        }
        body = {
            "contact_name": settings.avoxi_contact_name,
            "reference_number": f"hihello-{uuid.uuid4().hex[:12]}",
            "items": [{k: v for k, v in item.items() if v is not None}],
        }
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=self._headers()) as client:
            try:
                r = await client.post(self._url("/order"), json=body)
            except httpx.HTTPError as e:
                raise NumberProviderError(f"Couldn't reach AVOXI: {e}") from e
        self._check(r, "AVOXI couldn't place this order")
        try:
            payload = r.json()
        except ValueError:
            payload = {}
        data = payload.get("data") if isinstance(payload, dict) and isinstance(payload.get("data"), dict) else payload
        reference = data.get("reference_id") if isinstance(data, dict) else None
        _details.pop(number, None)
        logger.info("AVOXI_NUMBER_ORDERED number=%s ref=%s documents=%s", number, reference, details["documents"])

        if details["documents"]:
            warning = (
                "AVOXI needs documents for this number (for example proof of address); it will not activate until you "
                "upload them in your AVOXI account. "
            )
        else:
            warning = "AVOXI may take a little while to activate this number. "
        warning += "Then, in AVOXI, route the number to your LiveKit SIP address so calls reach your agent."
        return PurchaseResult(number=number, provider_ref=reference, warning=warning)
