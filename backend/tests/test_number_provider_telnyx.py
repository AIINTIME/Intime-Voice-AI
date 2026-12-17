"""Telnyx as a "Buy Phone Numbers" carrier (app/services/number_providers/telnyx.py). Fake HTTP only: the real Telnyx API
(which needs a key) has not been called; response shapes follow Telnyx's public v2 docs. Credentials are passed in as `creds`,
the way the Super Admin's sa_telephony_providers row supplies them (never from settings or .env)."""

import json

import httpx
import pytest

from app.services.number_providers import PROVIDERS
from app.services.number_providers import telnyx
from app.services.number_providers.base import NumberProviderError, ProviderNotConfigured

CREDS = {"api_key": "KEY-123", "connection_id": "conn-1"}
_REAL_CLIENT = httpx.AsyncClient  # the real class, captured once, so a second _fake_http in one test replaces the first fake


def _provider(**overrides):
    creds = dict(CREDS)
    creds.update(overrides)
    return telnyx.TelnyxProvider({k: v for k, v in creds.items() if v is not None})


def _fake_http(monkeypatch, handler):
    seen: list[httpx.Request] = []

    def wrapped(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(wrapped)
        return _REAL_CLIENT(*args, **kwargs)

    monkeypatch.setattr(telnyx.httpx, "AsyncClient", factory)
    return seen


AVAILABLE = {"data": [
    {
        "phone_number": "+13125550100",
        "phone_number_type": "local",
        "region_information": [{"region_type": "state", "region_name": "IL"}, {"region_type": "rate_center", "region_name": "CHICAGO"}],
        "cost_information": {"upfront_cost": "0.00", "monthly_cost": "1.00", "currency": "USD"},
        "requirements_met": True,
    },
    {"phone_number": "+13125550101", "phone_number_type": "toll_free", "requirements_met": False},
    {"phone_number": "+13125550102"},
]}


def test_telnyx_is_registered():
    assert PROVIDERS["telnyx"] is telnyx.TelnyxProvider


def test_missing_config_names_the_field_from_the_credentials():
    assert telnyx.TelnyxProvider().missing_config() == ["api_key"]
    assert _provider().missing_config() == []


async def test_unconfigured_search_is_refused():
    with pytest.raises(ProviderNotConfigured):
        await telnyx.TelnyxProvider().search("US", None, 5)


async def test_countries_are_sorted_by_name():
    names = [c.name for c in await _provider().list_countries()]
    assert names == sorted(names) and "United States" in names and "Germany" in names


async def test_search_uses_the_top_level_country_filter_and_maps_fields(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json=AVAILABLE))
    res = await _provider().search("us", "312", 2)
    assert [n.number for n in res] == ["+13125550100", "+13125550101"]  # stops at the limit
    first, second = res
    assert (first.country, first.region, first.locality, first.number_type) == ("US", "IL", "CHICAGO", "local")
    assert (first.monthly_fee, first.setup_fee, first.currency, first.needs_verification) == (1.0, 0.0, "USD", False)
    assert second.number_type == "toll free" and second.needs_verification is True and second.monthly_fee is None
    assert len(seen) == 1
    params = seen[0].url.params
    assert seen[0].headers["authorization"] == "Bearer KEY-123"
    assert params["filter[country_code]"] == "US"  # the documented, required filter
    assert "filter[phone_number][country_code]" not in params  # the nested form was the bug
    assert params["filter[phone_number][starts_with]"] == "312" and params["filter[features][]"] == "voice"
    assert params["filter[limit]"] == "2"


async def test_search_without_digits_sends_no_number_filter(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": []}))
    assert await _provider().search("GB", None, 500) == []
    assert "filter[phone_number][starts_with]" not in seen[0].url.params
    assert seen[0].url.params["filter[limit]"] == "100"  # Telnyx's own ceiling


async def test_search_404_is_no_numbers_but_422_is_an_error(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(404, json={}))
    assert await _provider().search("GB", None, 5) == []
    _fake_http(monkeypatch, lambda r: httpx.Response(422, json={"errors": [{"detail": "Invalid filter"}]}))
    with pytest.raises(NumberProviderError) as e:  # a filter Telnyx rejects must not look like an empty result
        await _provider().search("GB", None, 5)
    assert e.value.message == "Invalid filter"


async def test_search_tolerates_odd_response_shapes(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(200, content=b"not json"))
    assert await _provider().search("US", None, 5) == []
    _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": [None, "x", {"phone_number": "+1"}, {"cost_information": []}]}))
    assert [n.number for n in await _provider().search("US", None, 5)] == ["+1"]


async def test_bad_key_gives_a_clear_message_that_names_the_super_admin_screen(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(401, json={"errors": [{"detail": "Invalid"}]}))
    with pytest.raises(NumberProviderError) as e:
        await _provider().search("US", None, 5)
    assert "Super Admin" in e.value.message and "TELNYX_API_KEY" not in e.value.message


async def test_other_errors_show_telnyxs_own_detail(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(500, json={"errors": [{"title": "Boom", "detail": "Upstream is down"}]}))
    with pytest.raises(NumberProviderError) as e:
        await _provider().search("US", None, 5)
    assert e.value.message == "Upstream is down"


async def test_purchase_orders_the_number_with_the_connection_and_messaging_profile(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": {"id": "ord-9", "status": "success", "requirements_met": True}}))
    res = await _provider(messaging_profile_id="mp-1").purchase("+13125550100")
    assert (res.number, res.provider_ref, res.warning) == ("+13125550100", "ord-9", None)
    assert seen[0].method == "POST" and seen[0].url.path.endswith("/number_orders")
    assert json.loads(seen[0].content) == {
        "phone_numbers": [{"phone_number": "+13125550100"}], "connection_id": "conn-1", "messaging_profile_id": "mp-1",
    }


async def test_purchase_warns_when_no_connection_or_documents_missing(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": {"id": "ord-9", "status": "pending", "requirements_met": False}}))
    res = await _provider(connection_id=None).purchase("+13125550100")
    assert "No connection is set" in res.warning and "documents" in res.warning
    assert "connection_id" not in json.loads(seen[0].content)


async def test_purchase_says_activation_may_take_a_while_when_pending(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": {"id": "ord-9", "status": "pending"}}))
    res = await _provider().purchase("+13125550100")
    assert res.warning == "Telnyx may take a little while to activate this number."


async def test_purchase_failure_raises_with_telnyxs_detail(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(422, json={"errors": [{"detail": "Number no longer available"}]}))
    with pytest.raises(NumberProviderError) as e:
        await _provider().purchase("+13125550100")
    assert e.value.message == "Number no longer available"


async def test_purchase_without_a_key_is_refused_and_calls_nothing(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json={}))
    with pytest.raises(ProviderNotConfigured):
        await telnyx.TelnyxProvider().purchase("+13125550100")
    assert seen == []


def _owned(connection_id, number="+13125550100"):
    return {"data": [{"id": "pn-1", "phone_number": number, "connection_id": connection_id}]}


async def test_attach_inbound_patches_the_connection_when_different(monkeypatch):
    def handler(request):
        if request.method == "GET":
            return httpx.Response(200, json=_owned("other"))
        return httpx.Response(200, json={"data": {}})

    seen = _fake_http(monkeypatch, handler)
    assert await _provider().attach_inbound("+13125550100") is None
    patch = seen[-1]
    assert patch.method == "PATCH" and patch.url.path.endswith("/phone_numbers/pn-1")
    assert json.loads(patch.content) == {"connection_id": "conn-1"}


async def test_attach_inbound_does_nothing_when_already_attached(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json=_owned("conn-1")))
    assert await _provider().attach_inbound("+13125550100") is None
    assert [r.method for r in seen] == ["GET"]


async def test_attach_inbound_never_patches_a_different_number(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json=_owned("other", number="+13125559999")))
    assert "isn't in your Telnyx account" in await _provider().attach_inbound("+13125550100")
    assert [r.method for r in seen] == ["GET"]  # the first row came back, but it is not this number: no PATCH


async def test_attach_inbound_warns_instead_of_raising(monkeypatch):
    _fake_http(monkeypatch, lambda r: httpx.Response(200, json={"data": []}))
    assert "isn't in your Telnyx account" in await _provider().attach_inbound("+13125550100")
    assert "No connection is set" in await _provider(connection_id=None).attach_inbound("+13125550100")
    _fake_http(monkeypatch, lambda r: httpx.Response(401, json={}))
    assert "Super Admin" in await _provider().attach_inbound("+13125550100")


async def test_attach_inbound_with_no_key_does_nothing_and_calls_nothing(monkeypatch):
    seen = _fake_http(monkeypatch, lambda r: httpx.Response(200, json={}))
    assert await telnyx.TelnyxProvider().attach_inbound("+13125550100") is None
    assert seen == []
