"""Buy Phone Numbers across every carrier at once (NUMBER_PROVIDER = all / a list / one key).
Fake carriers only: no real Vobiz/Twilio/AVOXI call is made."""

import pytest
from fastapi import HTTPException

from app.config import settings
from app.routers import phone_numbers as router
from app.services import number_providers as np
from app.services.number_providers.base import (
    AvailableNumber,
    Country,
    NumberProvider,
    NumberProviderError,
    PurchaseResult,
)

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


def _fake(key, label, *, numbers=(), countries=(), missing=(), fail=None):
    class Fake(NumberProvider):
        def missing_config(self):
            return list(missing)

        async def list_countries(self):
            if fail:
                raise fail
            return [Country(code=c, name=n) for c, n in countries]

        async def search(self, country, query, limit):
            if fail:
                raise fail
            return list(numbers)

        async def purchase(self, number):
            return PurchaseResult(number=number, provider_ref=f"{key}-ref")

    Fake.key = key
    Fake.label = label
    return Fake()


def _num(number, fee):
    return AvailableNumber(number=number, country="US", monthly_fee=fee, currency="USD")


# ---------- the setting ----------

@pytest.mark.parametrize("value", ["all", "ALL", "", "  ", None, "vobiz,all"])
def test_all_or_blank_means_every_carrier(value):
    assert np.enabled_provider_keys(value if value is not None else "") == list(np.PROVIDERS)


def test_a_comma_list_keeps_order_and_drops_duplicates():
    assert np.enabled_provider_keys("twilio, vobiz,twilio") == ["twilio", "vobiz"]


def test_one_key_still_works_like_before(monkeypatch):
    monkeypatch.setattr(settings, "number_provider", "twilio")
    assert [p.key for p in np.get_enabled_providers()] == ["twilio"]
    assert np.get_active_provider().key == "twilio"


def test_an_unknown_key_is_refused_with_the_supported_list():
    with pytest.raises(NumberProviderError) as e:
        np.enabled_provider_keys("vobiz,plivo")
    assert "plivo" in e.value.message and "twilio" in e.value.message


def test_get_provider_only_returns_enabled_carriers(monkeypatch):
    monkeypatch.setattr(settings, "number_provider", "vobiz,twilio")
    assert np.get_provider("twilio").key == "twilio"
    with pytest.raises(NumberProviderError):
        np.get_provider("avoxi")


# ---------- the router ----------

@pytest.fixture
def two_carriers(monkeypatch):
    carriers = [
        _fake("vobiz", "Vobiz", numbers=[_num("+911", 9.0)], countries=[("IN", "India")]),
        _fake("twilio", "Twilio", numbers=[_num("+141", 1.0), _num("+142", None)], countries=[("US", "United States"), ("IN", "India")]),
    ]
    monkeypatch.setattr(router, "get_enabled_providers", lambda: carriers)
    return carriers


async def test_search_merges_all_carriers_tags_them_and_sorts_by_price(two_carriers):
    res = await router.search_available_numbers(country="us", search=None, limit=20)
    assert [(n.number, n.provider, n.provider_label) for n in res.numbers] == [
        ("+141", "twilio", "Twilio"),
        ("+911", "vobiz", "Vobiz"),
        ("+142", "twilio", "Twilio"),  # no price sorts last
    ]
    assert res.errors == []


async def test_one_failing_carrier_does_not_hide_the_others(monkeypatch):
    carriers = [
        _fake("vobiz", "Vobiz", fail=NumberProviderError("Vobiz is down")),
        _fake("twilio", "Twilio", numbers=[_num("+141", 1.0)]),
    ]
    monkeypatch.setattr(router, "get_enabled_providers", lambda: carriers)
    res = await router.search_available_numbers(country="US", search=None, limit=20)
    assert [n.number for n in res.numbers] == ["+141"]
    assert [(e.provider, e.message) for e in res.errors] == [("vobiz", "Vobiz is down")]


async def test_every_carrier_failing_is_a_502(monkeypatch):
    carriers = [_fake("vobiz", "Vobiz", fail=NumberProviderError("nope"))]
    monkeypatch.setattr(router, "get_enabled_providers", lambda: carriers)
    with pytest.raises(HTTPException) as e:
        await router.search_available_numbers(country="US", search=None, limit=20)
    assert e.value.status_code == 502


async def test_unconfigured_carriers_are_listed_but_not_searched(monkeypatch):
    carriers = [
        _fake("vobiz", "Vobiz", numbers=[_num("+911", 9.0)]),
        _fake("twilio", "Twilio", numbers=[_num("+141", 1.0)], missing=["TWILIO_AUTH_TOKEN"]),
    ]
    monkeypatch.setattr(router, "get_enabled_providers", lambda: carriers)
    listed = router.list_number_providers()
    assert [(p.key, p.configured, p.missing) for p in listed] == [("vobiz", True, []), ("twilio", False, ["TWILIO_AUTH_TOKEN"])]
    res = await router.search_available_numbers(country="US", search=None, limit=20)
    assert [n.provider for n in res.numbers] == ["vobiz"]


async def test_nothing_configured_is_a_clear_400(monkeypatch):
    monkeypatch.setattr(router, "get_enabled_providers", lambda: [_fake("vobiz", "Vobiz", missing=["VOBIZ_AUTH_ID"])])
    with pytest.raises(HTTPException) as e:
        await router.list_available_countries()
    assert e.value.status_code == 400


async def test_countries_are_the_deduplicated_union(two_carriers):
    res = await router.list_available_countries()
    assert [(c.code, c.name) for c in res] == [("IN", "India"), ("US", "United States")]


async def test_each_country_says_which_carriers_sell_there(two_carriers):
    res = {c.code: c.providers for c in await router.list_available_countries()}
    assert res == {"IN": ["vobiz", "twilio"], "US": ["twilio"]}


async def test_twilio_null_lists_give_no_numbers_not_a_crash(monkeypatch):
    """Twilio answers some countries (India) with a null list; that must read as 'nothing for sale'."""
    from app.services.number_providers import twilio as tw

    class Resp:
        status_code = 200

        def __init__(self, body):
            self._body = body

        def json(self):
            return self._body

    class Client:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **k):
            if "Pricing" in url or "pricing" in url:
                return Resp({"phone_number_prices": None, "price_unit": None})
            return Resp({"available_phone_numbers": None, "countries": None})

    monkeypatch.setattr(tw.httpx, "AsyncClient", Client)
    monkeypatch.setattr(tw.settings, "twilio_account_sid", "ACtest")
    monkeypatch.setattr(tw.settings, "twilio_auth_token", "token")
    provider = tw.TwilioProvider()
    assert await provider.search("IN", None, 10) == []
    assert await provider.list_countries() == []


async def test_purchase_uses_the_carrier_the_user_picked(monkeypatch):
    monkeypatch.setattr(settings, "number_provider", "all")
    bought = []

    class Db:
        def scalar(self, *_):
            return None

        def add(self, obj):
            bought.append(obj)

        def commit(self):
            pass

        def refresh(self, obj):
            import datetime
            import uuid

            obj.id, obj.enabled = uuid.uuid4(), True
            obj.created_at = obj.updated_at = datetime.datetime.now()

        def rollback(self):
            pass

    async def no_trunk(*_a, **_k):
        return None

    monkeypatch.setattr(router, "register_outbound_number", no_trunk)
    monkeypatch.setattr(router, "get_provider", lambda key: _fake(key, key.title()))
    res = await router.purchase_phone_number(router.PurchaseRequest(number="+14155550100", provider="twilio"), Db())
    assert bought[0].provider == "twilio" and res.number.number == "+14155550100"


async def test_purchase_rejects_a_carrier_that_is_not_enabled(monkeypatch):
    monkeypatch.setattr(settings, "number_provider", "vobiz")

    class Db:
        def scalar(self, *_):
            return None

    with pytest.raises(HTTPException) as e:
        await router.purchase_phone_number(router.PurchaseRequest(number="+14155550100", provider="twilio"), Db())
    assert e.value.status_code == 422
