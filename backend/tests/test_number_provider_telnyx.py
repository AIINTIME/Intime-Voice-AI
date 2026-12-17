"""Telnyx as a "Buy Phone Numbers" carrier (app/services/number_providers/telnyx.py). Fake HTTP only: the real Telnyx
API (which needs a key) has not been called; response shapes follow Telnyx's public v2 docs as remembered."""

import json

import httpx
import pytest

from app.config import settings
from app.services.number_providers import PROVIDERS
from app.services.number_providers import telnyx
from app.services.number_providers.base import NumberProviderError, ProviderNotConfigured


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(settings, "telnyx_api_key", "KEY-123")
    monkeypatch.setattr(settings, "telnyx_connection_id", "conn-1")


def _fake_http(monkeypatch, handler):
    seen: list[httpx.Request] = []

    def wrapped(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(wrapped)
        return real(*args, **kwargs)

    monkeypatch.setattr(telnyx.httpx, "AsyncClient", factory)
    return seen


AVAILABLE = {"data": [
    {
        "phone_number": "+13125550100",
        "region_information": [{"region_type": "state", "region_name": "IL"}, {"region_type": "rate_center", "region_name": "CHICAGO"}],
        "cost_information": {"upfront_cost": "0.00", "monthly_cost": "1.00", "currency": "USD"},
        "requirements_met": True,
    },
    {"phone_number": "+13125550101", "requirements_met": False},
]}


def test_telnyx_is_registered():
    assert PROVIDERS["telnyx"] is telnyx.TelnyxProvider


def test_missing_config_names_the_key(monkeypatch):
    monkeypatch.setattr(settings, "telnyx_api_key", None)
    assert telnyx.TelnyxProvider().missing_config() == ["TELNYX_API_KEY"]


async def test_unconfigured_search_is_refused(monkeypatch):
    monkeypatch.setattr(settings, "telnyx_api_key", None)
    with pytest.raises(ProviderNotConfigured):
        await telnyx.TelnyxProvider().search("US", None, 5)


async def test_countries_are_sorted_by_name():
    names = [c.name for c in await telnyx.TelnyxProvider().list_countries()]
    assert names == sorted(names) and "United States" in names


async def test_search_maps_fields_sends_auth_and_stops_at_limit(monkeypatch):
    def handler(request):
        return httpx.Response(200, json=AVAILABLE if request.url.params["filter[phone_number_type]"] == "local" else {"data": []})

    seen = _fake_http(monkeypatch, handler)
    res = await telnyx.TelnyxProvider().search("us", "312", 2)
    assert [n.number for n in res] == ["+13125550100", "+13125550101"]
    first = res[0]
    assert (first.country, first.region, first.locality, first.number_type) == ("US", "IL", "CHICAGO", "local")
    assert (first.monthly_fee, first.setup_fee, first.currency, first.needs_verification) == (1.0, 0.0, "USD", False)
    assert res[1].needs_verification is True and res[1].monthly_fee is None
    assert seen[0].headers["authorization"] == "Bearer KEY-123"
    assert seen[0].url.params["filter[country_code]"] == "US"
    assert seen[0].url.params["filter[phone_number][contains]"] == "312"
    assert len(seen) == 1  # the limit was met by the first type, so the others were not asked


async def test_search_skips_a_type_the_country_lacks(monkeypatch):
    def handler(request):
        if request.url.params["filter[phone_number_type]"] == "local":
            return httpx.Response(422, json={"errors": [{"detail": "unsupported"}]})
        return httpx.Response(200, json={"data": [{"phone_number": "+447700900123"}]})

    _fake_http(monkeypatch, handler)
    res = await telnyx.TelnyxProvider().search("GB", None, 5)
    assert [n.number for n in res] == ["+447700900123", "+447700900123"]  # mobile + toll free both answered


async def test_bad_key_gives_a_clear_message(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(401, json={"errors": [{"detail": "Invalid"}]}))
    with pytest.raises(NumberProviderError) as e:
        await telnyx.TelnyxProvider().search("US", None, 5)
    assert "TELNYX_API_KEY" in e.value.message


async def test_other_errors_show_telnyxs_own_detail(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(500, json={"errors": [{"title": "Boom", "detail": "Upstream is down"}]}))
    with pytest.raises(NumberProviderError) as e:
        await telnyx.TelnyxProvider().search("US", None, 5)
    assert e.value.message == "Upstream is down"


async def test_purchase_orders_the_number_with_the_connection(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": {"id": "ord-9", "status": "success", "requirements_met": True}}))
    res = await telnyx.TelnyxProvider().purchase("+13125550100")
    assert (res.number, res.provider_ref, res.warning) == ("+13125550100", "ord-9", None)
    assert seen[0].method == "POST" and seen[0].url.path.endswith("/number_orders")
    assert json.loads(seen[0].content) == {"phone_numbers": [{"phone_number": "+13125550100"}], "connection_id": "conn-1"}


async def test_purchase_warns_when_no_connection_or_documents_missing(monkeypatch):
    monkeypatch.setattr(settings, "telnyx_connection_id", None)
    _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": {"id": "ord-9", "status": "pending", "requirements_met": False}}))
    res = await telnyx.TelnyxProvider().purchase("+13125550100")
    assert "TELNYX_CONNECTION_ID" in res.warning and "documents" in res.warning


async def test_purchase_failure_raises(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(422, json={"errors": [{"detail": "Number no longer available"}]}))
    with pytest.raises(NumberProviderError) as e:
        await telnyx.TelnyxProvider().purchase("+13125550100")
    assert e.value.message == "Number no longer available"


def _owned(connection_id):
    return {"data": [{"id": "pn-1", "phone_number": "+13125550100", "connection_id": connection_id}]}


async def test_attach_inbound_patches_the_connection_when_different(monkeypatch):
    def handler(request):
        if request.method == "GET":
            return httpx.Response(200, json=_owned("other"))
        return httpx.Response(200, json={"data": {}})

    seen = _fake_http(monkeypatch, handler)
    assert await telnyx.TelnyxProvider().attach_inbound("+13125550100") is None
    patch = seen[-1]
    assert patch.method == "PATCH" and patch.url.path.endswith("/phone_numbers/pn-1")
    assert json.loads(patch.content) == {"connection_id": "conn-1"}


async def test_attach_inbound_does_nothing_when_already_attached(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json=_owned("conn-1")))
    assert await telnyx.TelnyxProvider().attach_inbound("+13125550100") is None
    assert [r.method for r in seen] == ["GET"]


async def test_attach_inbound_warns_instead_of_raising(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": []}))
    assert "isn't in your Telnyx account" in await telnyx.TelnyxProvider().attach_inbound("+13125550100")
    monkeypatch.setattr(settings, "telnyx_connection_id", None)
    assert "TELNYX_CONNECTION_ID" in await telnyx.TelnyxProvider().attach_inbound("+13125550100")
    monkeypatch.setattr(settings, "telnyx_api_key", None)
    assert await telnyx.TelnyxProvider().attach_inbound("+13125550100") is None
