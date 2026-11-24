"""Landing-page demo call: India-only number check + rate limiter (app/routers/public_demo.py)."""

import pytest

pd = pytest.importorskip("app.routers.public_demo", reason="requires the full backend dependencies")


@pytest.mark.parametrize(
    "raw",
    ["+919876543210", "98765 43210", "+91 98765-43210", "919876543210", "00919876543210", "(98765) 43210"],
)
def test_indian_mobiles_normalise_to_e164(raw):
    assert pd.normalize_indian_number(raw) == "+919876543210"


@pytest.mark.parametrize(
    "raw",
    ["+12025550123", "+971501234567", "+442071838750", "12345", "", "+9112345", "+915876543210", "abc", "+91987654321"],
)
def test_non_indian_or_invalid_rejected(raw):
    assert pd.normalize_indian_number(raw) is None


def test_rate_limit_per_number_and_ip():
    pd._hits.clear()
    t = 1_000_000.0
    assert pd.check_and_record("+919876543210", "1.1.1.1", t) is None
    # same number again within 10 minutes -> blocked
    assert pd.check_and_record("+919876543210", "2.2.2.2", t + 60) is not None
    # after 10 minutes it is allowed again (limit is 3/day)
    assert pd.check_and_record("+919876543210", "2.2.2.2", t + 11 * 60) is None


def test_rate_limit_per_ip():
    pd._hits.clear()
    t = 2_000_000.0
    for i in range(5):
        assert pd.check_and_record(f"+9198765432{i:02d}", "9.9.9.9", t + i) is None
    assert pd.check_and_record("+919800000099", "9.9.9.9", t + 10) is not None
    assert pd.check_and_record("+919800000099", "8.8.8.8", t + 10) is None


def test_voice_slug_whitelist_and_names():
    # The older voice carousel's six slugs, plus the 19 landing-carousel card slugs (checked in the test below).
    legacy = {s for s in pd.DEMO_VOICE_AGENTS if not s.startswith(("popular-", "industry-", "language-"))}
    assert legacy == {
        "citizen-helpline", "sahosh", "hotel-receptionist", "admissions", "order-tracking", "real-estate",
    }
    assert pd.DEMO_VOICE_AGENTS["order-tracking"] == "Order Tracking Agent"


def test_browser_voice_demos_have_no_visitor_limits(monkeypatch):
    """Talk with Ola and the carousel cards are not rate limited (only the real phone call is)."""
    import uuid

    from app.schemas.agent_version import TestCallTokenResponse

    started = []

    async def fake_token(agent_id, **kw):
        started.append(kw)
        return TestCallTokenResponse(url="wss://x", token="t", room_name="r")

    monkeypatch.setattr(pd, "_resolve_voice_agent_id", lambda slug: uuid.uuid4())
    monkeypatch.setattr(pd, "build_test_call_token", fake_token)
    pd._hits.clear()
    for _ in range(40):  # far more than the old 6 per hour per IP / 12 recent in total
        asyncio.run(pd.create_demo_voice_token("ola", request=None))
        asyncio.run(pd.create_demo_voice_token("popular-sales", request=None))
    assert len(started) == 80
    assert not hasattr(pd, "check_voice_limits")
    # the real phone call keeps its limits
    assert pd.check_and_record("+919876543210", "1.1.1.1", 5_000_000.0) is None
    assert pd.check_and_record("+919876543210", "1.1.1.1", 5_000_060.0) is not None


# ---------- supported countries / international numbers / the "ola" voice slug ----------

import asyncio  # noqa: E402

def _hero_numbers(monkeypatch, numbers):
    monkeypatch.setattr(pd, "_hero_agent_numbers", lambda: list(numbers))
    monkeypatch.setattr(pd, "_country_cache", None)


def test_countries_are_the_unique_countries_of_the_hero_agents_numbers(monkeypatch):
    # one Indian Vobiz number, three Twilio numbers (two in the US, one in the UK): each country once, sorted by name
    _hero_numbers(monkeypatch, ["+919876543210", "+14155550100", "+12125550101", "+442071838750"])
    assert asyncio.run(pd.supported_countries(now=100.0)) == [
        ("IN", "India"), ("GB", "United Kingdom"), ("US", "United States"),
    ]


def test_countries_follow_the_mapped_numbers_and_refresh_after_a_minute(monkeypatch):
    _hero_numbers(monkeypatch, ["+919876543210"])
    assert asyncio.run(pd.supported_countries(now=100.0)) == [("IN", "India")]
    monkeypatch.setattr(pd, "_hero_agent_numbers", lambda: ["+919876543210", "+971501234567"])  # a new number is mapped
    assert asyncio.run(pd.supported_countries(now=130.0)) == [("IN", "India")]  # still inside the 60 s cache
    assert asyncio.run(pd.supported_countries(now=100.0 + pd._COUNTRY_CACHE_SECONDS + 1)) == [
        ("IN", "India"), ("AE", "United Arab Emirates"),
    ]


def test_countries_fall_back_to_india_when_the_hero_agent_has_no_number(monkeypatch):
    _hero_numbers(monkeypatch, [])
    assert asyncio.run(pd.supported_countries(now=1.0)) == [("IN", "India")]


@pytest.mark.parametrize(
    "number,iso",
    [("+919876543210", "IN"), ("+14155550100", "US"), ("+442071838750", "GB"), ("+971501234567", "AE"),
     ("+77012345678", "RU"), ("+61412345678", "AU"), ("919876543210", "IN"), ("abc", None), (None, None), ("", None)],
)
def test_country_of_number(number, iso):
    from app.services.dial_codes import country_of_number

    assert country_of_number(number) == iso


@pytest.mark.parametrize(
    "raw,supported,expected",
    [
        ("98765 43210", {"IN"}, "+919876543210"),
        ("+14155550100", {"IN", "US"}, "+14155550100"),
        ("0014155550100", {"US"}, "+14155550100"),
        ("+44 20 7183 8750", {"IN", "GB"}, "+442071838750"),
        ("+14155550100", {"IN"}, None),  # country not supported
        ("9876543210", {"US"}, None),  # India not supported
        ("+1415", {"US"}, None),  # too short
        ("hello", {"IN"}, None),
    ],
)
def test_demo_numbers_must_belong_to_a_supported_country(raw, supported, expected):
    assert pd.normalize_demo_number(raw, supported) == expected


def test_ola_voice_slug_uses_the_demo_agent_and_other_slugs_stay_fixed(monkeypatch):
    import uuid

    demo_id = uuid.uuid4()
    monkeypatch.setattr(pd, "_resolve_demo_agent_id", lambda: demo_id)
    assert pd._resolve_voice_agent_id(pd.OLA_SLUG) == demo_id
    with pytest.raises(pd.HTTPException) as e:
        asyncio.run(pd.create_demo_voice_token("not-a-real-slug", request=None))
    assert e.value.status_code == 404


def test_every_carousel_card_slug_is_a_known_demo_agent():
    """The landing carousel (frontend/Mockup Data/landing/agents-platform.json) must only use slugs the server allows,
    and every allowed card slug must be used by a card, so a renamed card can never silently lose its agent."""
    import json
    import pathlib

    path = pathlib.Path(__file__).resolve().parents[2] / "frontend" / "Mockup Data" / "landing" / "agents-platform.json"
    if not path.exists():
        pytest.skip("frontend data not present")
    data = json.loads(path.read_text(encoding="utf-8"))
    slugs = [c["slug"] for tab in data.values() for c in tab if c.get("slug")]
    assert len(slugs) == 19 and len(set(slugs)) == 19
    for slug in slugs:
        assert slug in pd.DEMO_VOICE_AGENTS, slug
    card_prefixes = ("popular-", "industry-", "language-")
    assert {s for s in pd.DEMO_VOICE_AGENTS if s.startswith(card_prefixes)} == set(slugs)
    assert pd.DEMO_VOICE_AGENTS["language-odia"] == "Agriculture & Citizen Services Advisor"
    assert pd.DEMO_VOICE_AGENTS["language-nepali"] == "Tourism & Travel Assistant"
    assert pd.DEMO_VOICE_AGENTS["popular-womens-safety"] == "Sahosh"
    assert pd.DEMO_VOICE_AGENTS["industry-cars"] == "T4-AUT-01-Car Showroom & Service Advisor"
    assert pd.DEMO_VOICE_AGENTS["industry-real-estate"] == "Real Estate Agent"


class _A:
    def __init__(self, name):
        self.name = name


@pytest.mark.parametrize(
    "stored",
    ["Agriculture & Citizen Services Advisor", "Agriculture  &  Citizen Services Advisor", "Agriculture & Citizen Services Advisor ",
     "agriculture & citizen services advisor", "Agriculture\u00a0& Citizen Services Advisor", "Agriculture &amp; Citizen Services Advisor"],
)
def test_agent_names_match_despite_invisible_differences(stored):
    other = _A("Something Else")
    assert pd.match_agent_name(["Agriculture & Citizen Services Advisor"], [other, _A(stored)]).name == stored


def test_curly_apostrophe_and_no_match():
    assert pd.match_agent_name(["Women's Safety"], [_A("Women\u2019s Safety")]) is not None
    assert pd.match_agent_name(["Sahosh"], [_A("Sahosh Two")]) is None


# ---------- "Get a Call from Ola": the call is placed as a caller inside the demo agent's tenant ----------
# Regression (2026-11-23): after multi-tenancy, trigger_outbound_call needs a `caller`. This public route called it without one,
# so it read FastAPI's Depends placeholder and every visitor got HTTP 500. No test ran the route itself, so CI stayed green.

import inspect  # noqa: E402
import uuid  # noqa: E402
from types import SimpleNamespace  # noqa: E402

from fastapi import HTTPException  # noqa: E402


def _demo_setup(monkeypatch, trigger, tenant="has-tenant"):
    tenant_id, agent_id = uuid.uuid4(), uuid.uuid4()

    async def countries(now=None):
        return [("IN", "India")]

    monkeypatch.setattr(pd, "supported_countries", countries)
    monkeypatch.setattr(pd, "_resolve_demo_agent_id", lambda: agent_id)
    monkeypatch.setattr(pd, "_agent_tenant_id", lambda _id: tenant_id if tenant == "has-tenant" else None)
    monkeypatch.setattr(pd, "trigger_outbound_call", trigger)
    pd._hits.clear()
    return tenant_id, agent_id


def _get_a_call():
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="1.2.3.4"))
    return asyncio.run(pd.place_demo_call(pd.DemoCallRequest.model_validate({"mobileNumber": "9876543210"}), request))


def test_get_a_call_places_the_call_as_a_caller_in_the_demo_agents_tenant(monkeypatch):
    seen = {}

    async def fake_trigger(payload, caller):  # same shape as the real route: no default, so a missing caller is a TypeError
        seen["payload"], seen["caller"] = payload, caller

    tenant_id, agent_id = _demo_setup(monkeypatch, fake_trigger)
    assert _get_a_call().message == "Calling you now. Please pick up your phone."
    assert seen["caller"].tenant_id == tenant_id and seen["caller"].user_id is None
    assert seen["payload"].to == "+919876543210" and seen["payload"].agent_id == str(agent_id)


def test_the_real_route_accepts_exactly_the_arguments_the_demo_passes():
    """Offline guard: bind the demo's call to the REAL function signature, so a rename or a new required argument fails here."""
    from app.routers import outbound
    from app.schemas.telephony import PlaceCallRequest
    from app.services.api_keys import CallCaller

    inspect.signature(outbound.trigger_outbound_call).bind(
        PlaceCallRequest(to="+919876543210", agent_id=str(uuid.uuid4())), caller=CallCaller(tenant_id=uuid.uuid4())
    )


def test_an_unexpected_error_gives_the_friendly_503_not_a_500(monkeypatch):
    async def boom(payload, caller):
        raise RuntimeError("something nobody expected")

    _demo_setup(monkeypatch, boom)
    with pytest.raises(HTTPException) as err:
        _get_a_call()
    assert err.value.status_code == 503 and "couldn't place the call" in err.value.detail


def test_a_busy_agent_and_a_refused_call_keep_their_messages(monkeypatch):
    async def busy(payload, caller):
        raise HTTPException(status_code=409, detail="Another outbound call is currently active.")

    _demo_setup(monkeypatch, busy)
    with pytest.raises(HTTPException) as err:
        _get_a_call()
    assert err.value.status_code == 409 and "busy" in err.value.detail

    async def refused(payload, caller):
        raise HTTPException(status_code=400, detail="This agent has no outbound phone number assigned.")

    _demo_setup(monkeypatch, refused)
    with pytest.raises(HTTPException) as err:
        _get_a_call()
    assert err.value.status_code == 503 and "outbound phone number" not in err.value.detail  # the real reason stays in the log


def test_an_agent_with_no_tenant_is_not_called(monkeypatch):
    called = []

    async def never(payload, caller):
        called.append(1)

    _demo_setup(monkeypatch, never, tenant=None)
    with pytest.raises(HTTPException) as err:
        _get_a_call()
    assert err.value.status_code == 503 and not called
