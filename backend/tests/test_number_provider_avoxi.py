"""AVOXI as a "Buy Phone Numbers" carrier (app/services/number_providers/avoxi.py). Fake HTTP only: the real AVOXI API
(which needs a token) has not been called; response shapes follow AVOXI's public docs."""

import json

import httpx
import pytest

from app.config import settings
from app.services.number_providers import PROVIDERS, get_active_provider
from app.services.number_providers import avoxi
from app.services.number_providers.base import NumberProviderError, ProviderNotConfigured


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(settings, "avoxi_api_token", "tok-123")
    monkeypatch.setattr(settings, "avoxi_contact_name", "Ops Team")
    monkeypatch.setattr(settings, "avoxi_base_url", "https://genius.avoxi.test/api/v2")
    avoxi._details.clear()
    yield
    avoxi._details.clear()


def _fake_http(monkeypatch, handler):
    """Make the adapter's httpx.AsyncClient talk to `handler` instead of the network; returns the requests it saw."""
    seen: list[httpx.Request] = []

    def wrapped(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(wrapped)
        return real(*args, **kwargs)

    monkeypatch.setattr(avoxi.httpx, "AsyncClient", factory)
    return seen


INVENTORY = {"data": {"items": [
    {"number_e164": "+493012345678", "country": "DE", "number_type": "Local", "region": "Berlin", "required_documents": []},
    {"number_e164": "+498912345678", "country": "DE", "number_type": "Local", "region": "Munich",
     "required_documents": [{"document_type_id": 4, "name": "Proof of address"}]},
]}}
PRODUCTS = {"data": [
    {"number_type": "Local", "regions": [
        {"region": "Berlin", "products": [
            {"id": 11, "name": "Berlin Basic", "monthly_fee": "9.50", "setup_fee": "0", "currency": "USD"},
            {"id": 12, "name": "Berlin Plus", "monthly_fee": "14.00", "setup_fee": "5", "currency": "USD"},
        ]},
        {"region": "Munich", "products": [{"id": 21, "name": "Munich Basic", "monthly_fee": 11.0, "setup_fee": 2.0}]},
    ]},
]}


def _router(inventory=INVENTORY, products=PRODUCTS, order=None, countries=None):
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path.endswith("/countries"):
            return httpx.Response(200, json=countries if countries is not None else [])
        if "/inventory/" in path:
            return httpx.Response(200, json=inventory)
        if "/products/" in path:
            return httpx.Response(200, json=products)
        if path.endswith("/order"):
            return order(request) if callable(order) else httpx.Response(200, json=order or {"data": {"reference_id": "REF-1"}})
        return httpx.Response(404, json={"message": "no route"})

    return handler


# ---------- registry and configuration ----------

def test_the_registry_lists_avoxi_and_the_switch_selects_it(monkeypatch):
    assert "avoxi" in PROVIDERS
    monkeypatch.setattr(settings, "number_provider", "avoxi")
    provider = get_active_provider()
    assert provider.key == "avoxi" and provider.label == "AVOXI"


def test_missing_config_names_both_settings(monkeypatch):
    monkeypatch.setattr(settings, "avoxi_api_token", None)
    monkeypatch.setattr(settings, "avoxi_contact_name", "")
    assert avoxi.AvoxiProvider().missing_config() == ["AVOXI_API_TOKEN", "AVOXI_CONTACT_NAME"]
    monkeypatch.setattr(settings, "avoxi_api_token", "x")
    monkeypatch.setattr(settings, "avoxi_contact_name", "y")
    assert avoxi.AvoxiProvider().missing_config() == []


async def test_nothing_is_called_without_credentials(monkeypatch):
    monkeypatch.setattr(settings, "avoxi_api_token", None)
    seen = _fake_http(monkeypatch, _router())
    with pytest.raises(ProviderNotConfigured):
        await avoxi.AvoxiProvider().search("DE", None, 10)
    assert seen == []


# ---------- countries ----------

async def test_countries_are_sorted_and_only_two_letter_codes_are_usable(monkeypatch):
    countries = [
        {"id": "DE", "english_name": "Germany"},
        {"id": "AU", "english_name": "Australia"},
        {"id": 276, "english_name": "Numeric only"},          # cannot be searched by the pop-up: skipped
        {"id": "USA", "english_name": "Three letters"},        # skipped
    ]
    _fake_http(monkeypatch, _router(countries=countries))
    result = await avoxi.AvoxiProvider().list_countries()
    assert [(c.code, c.name) for c in result] == [("AU", "Australia"), ("DE", "Germany")]


async def test_countries_accept_a_wrapped_response_and_send_the_bearer_token(monkeypatch):
    seen = _fake_http(monkeypatch, _router(countries={"data": [{"id": "fr", "english_name": "France"}]}))
    result = await avoxi.AvoxiProvider().list_countries()
    assert [(c.code, c.name) for c in result] == [("FR", "France")]
    assert seen[0].headers["authorization"] == "Bearer tok-123"
    assert str(seen[0].url) == "https://genius.avoxi.test/api/v2/countries"


# ---------- search ----------

async def test_search_maps_numbers_prices_and_documents(monkeypatch):
    seen = _fake_http(monkeypatch, _router())
    found = await avoxi.AvoxiProvider().search("DE", "123", 20)
    berlin, munich = found
    assert (berlin.number, berlin.country, berlin.region, berlin.number_type) == ("+493012345678", "DE", "Berlin", "Local")
    assert berlin.monthly_fee == 9.5 and berlin.setup_fee == 0.0 and berlin.currency == "USD"   # the cheapest Berlin product
    assert berlin.needs_verification is False
    assert munich.monthly_fee == 11.0 and munich.needs_verification is True                      # documents required
    inventory_request = next(r for r in seen if "/inventory/DE" in r.url.path)
    assert inventory_request.url.params["contains"] == "123" and inventory_request.url.params["limit"] == "20"


async def test_search_caps_the_limit_and_strips_non_digits_from_the_query(monkeypatch):
    seen = _fake_http(monkeypatch, _router())
    await avoxi.AvoxiProvider().search("DE", "+49 (30) x", 500)
    params = next(r for r in seen if "/inventory/" in r.url.path).url.params
    assert params["limit"] == "100" and params["contains"] == "4930"


async def test_search_still_works_when_pricing_fails(monkeypatch):
    def handler(request):
        if "/products/" in request.url.path:
            return httpx.Response(500, json={"message": "boom"})
        return httpx.Response(200, json=INVENTORY)

    _fake_http(monkeypatch, handler)
    found = await avoxi.AvoxiProvider().search("DE", None, 10)
    assert len(found) == 2 and all(n.monthly_fee is None for n in found)       # "price on purchase", not an error


async def test_search_accepts_a_bare_list_and_alias_field_names(monkeypatch):
    _fake_http(monkeypatch, _router(inventory=[{"e164": "+33123456789", "number_type": "Local"}], products=[]))
    (n,) = await avoxi.AvoxiProvider().search("FR", None, 10)
    assert n.number == "+33123456789" and n.country == "FR"


async def test_search_with_no_inventory_is_empty_not_an_error(monkeypatch):
    _fake_http(monkeypatch, lambda request: httpx.Response(404, json={"message": "none"}))
    assert await avoxi.AvoxiProvider().search("ZZ", None, 10) == []


async def test_a_rejected_token_gives_a_clear_message(monkeypatch):
    _fake_http(monkeypatch, lambda request: httpx.Response(401, json={"message": "nope"}))
    with pytest.raises(NumberProviderError, match="AVOXI_API_TOKEN"):
        await avoxi.AvoxiProvider().search("DE", None, 10)


async def test_a_network_failure_becomes_a_provider_error(monkeypatch):
    def boom(request):
        raise httpx.ConnectError("no route")

    _fake_http(monkeypatch, boom)
    with pytest.raises(NumberProviderError, match="Couldn't reach AVOXI"):
        await avoxi.AvoxiProvider().search("DE", None, 10)


# ---------- purchase ----------

async def test_buying_places_one_order_with_the_details_from_the_search(monkeypatch):
    orders: list[dict] = []

    def order(request):
        orders.append(json.loads(request.content))
        return httpx.Response(200, json={"data": {"reference_id": "REF-42"}})

    _fake_http(monkeypatch, _router(order=order))
    provider = avoxi.AvoxiProvider()
    await provider.search("DE", None, 10)
    result = await provider.purchase("+493012345678")

    assert result.number == "+493012345678" and result.provider_ref == "REF-42"
    (body,) = orders
    assert body["contact_name"] == "Ops Team" and body["reference_number"].startswith("hihello-")
    assert body["items"] == [{
        "number_e164": "+493012345678", "country": "DE", "number_type": "Local", "region": "Berlin",
        "product_id": 11, "quantity": 1,
    }]
    assert "route the number" in result.warning and "documents" not in result.warning


async def test_a_number_that_needs_documents_says_so(monkeypatch):
    _fake_http(monkeypatch, _router())
    provider = avoxi.AvoxiProvider()
    await provider.search("DE", None, 10)
    result = await provider.purchase("+498912345678")
    assert "documents" in result.warning and "will not activate" in result.warning


async def test_buying_a_number_that_was_not_searched_first_fails_clearly_without_calling_avoxi(monkeypatch):
    seen = _fake_http(monkeypatch, _router())
    with pytest.raises(NumberProviderError, match="Search for this number again"):
        await avoxi.AvoxiProvider().purchase("+493099999999")
    assert seen == []


async def test_a_number_can_only_be_bought_once_per_search(monkeypatch):
    _fake_http(monkeypatch, _router())
    provider = avoxi.AvoxiProvider()
    await provider.search("DE", None, 10)
    await provider.purchase("+493012345678")
    with pytest.raises(NumberProviderError, match="Search for this number again"):
        await provider.purchase("+493012345678")        # a repeat click must not place a second paid order


async def test_remembered_details_expire(monkeypatch):
    _fake_http(monkeypatch, _router())
    provider = avoxi.AvoxiProvider()
    await provider.search("DE", None, 10)
    exp, details = avoxi._details["+493012345678"]
    avoxi._details["+493012345678"] = (0.0, details)     # long expired
    with pytest.raises(NumberProviderError, match="Search for this number again"):
        await provider.purchase("+493012345678")


async def test_order_errors_are_shown_to_the_user(monkeypatch):
    _fake_http(monkeypatch, _router(order=lambda request: httpx.Response(422, json={"message": "Documents missing for DE Local"})))
    provider = avoxi.AvoxiProvider()
    await provider.search("DE", None, 10)
    with pytest.raises(NumberProviderError, match="Documents missing"):
        await provider.purchase("+493012345678")


async def test_the_token_is_never_logged(monkeypatch, caplog):
    import logging

    _fake_http(monkeypatch, _router())
    provider = avoxi.AvoxiProvider()
    with caplog.at_level(logging.DEBUG):
        await provider.search("DE", None, 10)
        await provider.purchase("+493012345678")
    assert "tok-123" not in " ".join(r.getMessage() for r in caplog.records)
