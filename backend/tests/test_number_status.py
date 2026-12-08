"""Whether a number can really make calls, as its carrier says it (app/services/number_status.py).

Carrier-neutral: only a number its carrier says is NOT ready is ever reported. Fake carriers only, no network."""

import pytest
from fastapi import HTTPException

from app.config import settings
from app.routers import campaigns as campaigns_router
from app.routers import phone_numbers as router
from app.services import number_status
from app.services.number_providers import vobiz as vobiz_mod
from app.services.number_providers.base import (
    STATE_BLOCKED,
    STATE_INACTIVE,
    STATE_READY,
    STATE_UNKNOWN,
    STATE_VERIFICATION_REQUIRED,
    Country,
    NumberProvider,
    NumberProviderError,
    NumberStatus,
    PurchaseResult,
)

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


@pytest.fixture(autouse=True)
def _fresh_cache():
    number_status.clear_cache()
    yield
    number_status.clear_cache()


# Shapes taken from real Vobiz output (8 Dec 2026), numbers changed.
KYC_PENDING = {
    "e164": "+919000000001", "status": "active", "region": "92 Series", "is_blocked": False,
    "aadhaar_verification_required": True, "aadhaar_verified": False, "minimum_commitment_months": 6, "monthly_fee": 1000,
}
FINE = {
    "e164": "+918000000002", "status": "active", "region": "Karnataka", "is_blocked": False,
    "aadhaar_verification_required": False, "aadhaar_verified": False, "minimum_commitment_months": 0, "monthly_fee": 500,
}


# ---------- Vobiz: its own fields to the shared states ----------


def test_a_pending_kyc_number_is_not_ready_even_though_vobiz_says_active():
    s = vobiz_mod.vobiz_status(KYC_PENDING)
    assert s.state == STATE_VERIFICATION_REQUIRED and "KYC" in s.message


def test_a_number_that_needs_kyc_and_has_it_is_ready():
    assert vobiz_mod.vobiz_status({**KYC_PENDING, "aadhaar_verified": True}).state == STATE_READY


def test_a_normal_number_is_ready_and_says_nothing():
    s = vobiz_mod.vobiz_status(FINE)
    assert s.state == STATE_READY and s.message is None


def test_blocked_and_inactive_numbers_are_not_ready():
    assert vobiz_mod.vobiz_status({**FINE, "is_blocked": True}).state == STATE_BLOCKED
    assert vobiz_mod.vobiz_status({**FINE, "status": "suspended"}).state == STATE_INACTIVE


def test_a_response_with_none_of_the_known_fields_is_unknown_not_blocked():
    assert vobiz_mod.vobiz_status({"e164": "+911"}).state == STATE_UNKNOWN
    assert vobiz_mod.vobiz_status({}).state == STATE_UNKNOWN


class _Resp:
    def __init__(self, body, status=200):
        self._body, self.status_code = body, status

    def json(self):
        return self._body


def _fake_vobiz_client(body, status=200):
    class Client:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **k):
            return _Resp(body, status)

    return Client


async def test_vobiz_reads_owned_numbers_and_the_for_sale_commitment(monkeypatch):
    monkeypatch.setattr(vobiz_mod.settings, "vobiz_auth_id", "id")
    monkeypatch.setattr(vobiz_mod.settings, "vobiz_auth_token", "tok")
    monkeypatch.setattr(vobiz_mod.httpx, "AsyncClient", _fake_vobiz_client([KYC_PENDING, FINE]))
    provider = vobiz_mod.VobizProvider()
    statuses = await provider.number_statuses()
    assert statuses["+919000000001"].state == STATE_VERIFICATION_REQUIRED and statuses["+918000000002"].state == STATE_READY
    found = await provider.search("IN", None, 10)
    assert [(n.number, n.needs_verification, n.minimum_commitment_months) for n in found] == [
        ("+919000000001", True, 6),
        ("+918000000002", False, None),  # 0 months means no minimum
    ]


async def test_vobiz_null_list_and_http_error(monkeypatch):
    monkeypatch.setattr(vobiz_mod.settings, "vobiz_auth_id", "id")
    monkeypatch.setattr(vobiz_mod.settings, "vobiz_auth_token", "tok")
    monkeypatch.setattr(vobiz_mod.httpx, "AsyncClient", _fake_vobiz_client({"items": None, "data": None}))
    assert await vobiz_mod.VobizProvider().number_statuses() == {}
    monkeypatch.setattr(vobiz_mod.httpx, "AsyncClient", _fake_vobiz_client({"message": "no"}, 500))
    with pytest.raises(NumberProviderError):
        await vobiz_mod.VobizProvider().number_statuses()


# ---------- the shared lookup ----------


def _carrier(key, statuses=None, *, fail=None, missing=()):
    calls = []

    class C(NumberProvider):
        def missing_config(self):
            return list(missing)

        async def list_countries(self):
            return [Country("IN", "India")]

        async def search(self, *_):
            return []

        async def purchase(self, number):
            return PurchaseResult(number=number)

        async def number_statuses(self):
            calls.append(1)
            if fail:
                raise fail
            return statuses or {}

    C.key = key
    C.label = key.title()
    c = C()
    c.calls = calls
    return c


def _use(monkeypatch, *carriers):
    monkeypatch.setattr(number_status, "get_enabled_providers", lambda: list(carriers))


async def test_only_numbers_that_need_attention_are_reported(monkeypatch):
    a = _carrier("a", {
        "+911": NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending"),
        "+912": NumberStatus(STATE_READY),
        "+913": NumberStatus(STATE_UNKNOWN),
        "+914": NumberStatus(STATE_BLOCKED, "blocked"),
    })
    _use(monkeypatch, a)
    found = await number_status.blocking_statuses(["+911", "+912", "+913", "+914", "+915"])
    assert set(found) == {"+911", "+914"}  # ready, unknown and not-listed numbers show nothing


async def test_a_number_nobody_asked_about_is_never_returned(monkeypatch):
    _use(monkeypatch, _carrier("a", {"+999": NumberStatus(STATE_INACTIVE, "off")}))
    assert await number_status.blocking_statuses(["+911"]) == {}


async def test_a_carrier_with_no_mapping_shows_nothing(monkeypatch):
    _use(monkeypatch, _carrier("twilio"), _carrier("avoxi"))
    assert await number_status.blocking_statuses(["+911"]) == {}


async def test_a_failing_or_unconfigured_carrier_never_blocks_and_never_raises(monkeypatch):
    good = _carrier("good", {"+911": NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending")})
    bad = _carrier("bad", fail=NumberProviderError("down"))
    off = _carrier("off", {"+911": NumberStatus(STATE_BLOCKED, "x")}, missing=("KEY",))
    _use(monkeypatch, bad, off, good)
    found = await number_status.blocking_statuses(["+911"])
    assert found["+911"].message == "KYC pending" and not off.calls  # the unconfigured carrier is not even asked
    _use(monkeypatch, bad)
    assert await number_status.blocking_statuses(["+911"]) == {}


async def test_answers_are_cached_for_a_minute_unless_fresh_is_asked(monkeypatch):
    a = _carrier("a", {"+911": NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending")})
    _use(monkeypatch, a)
    await number_status.blocking_statuses(["+911"])
    await number_status.blocking_statuses(["+911"])
    assert len(a.calls) == 1
    await number_status.blocking_statuses(["+911"], fresh=True)
    assert len(a.calls) == 2


def test_a_broken_provider_setting_fails_open(monkeypatch):
    def boom():
        raise NumberProviderError("Unknown number provider")

    monkeypatch.setattr(number_status, "get_enabled_providers", boom)
    assert number_status.blocking_status_sync("+911") is None


def test_the_sync_check_reports_a_blocked_number(monkeypatch):
    _use(monkeypatch, _carrier("a", {"+911": NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending")}))
    assert number_status.blocking_status_sync("+911").message == "KYC pending"
    assert number_status.blocking_status_sync("+912") is None


# ---------- the routes ----------


async def test_carrier_status_lists_only_this_accounts_numbers_that_need_attention(monkeypatch):
    _use(monkeypatch, _carrier("a", {
        "+911": NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending"),
        "+912": NumberStatus(STATE_READY),
        "+999": NumberStatus(STATE_BLOCKED, "another organisation's number"),
    }))

    class Rows:
        def all(self):
            return [("+911",), ("+912",)]

    class Db:
        def execute(self, *_):
            return Rows()

    out = await router.carrier_status(Db())
    assert [(o.number, o.state, o.message) for o in out] == [("+911", STATE_VERIFICATION_REQUIRED, "KYC pending")]


async def test_a_purchase_warns_only_when_the_carrier_says_the_number_cannot_call_yet(monkeypatch):
    monkeypatch.setattr(settings, "number_provider", "all")

    class Db:
        def scalar(self, *_):
            return None

        def add(self, obj):
            pass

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

    carrier = _carrier("a", {
        "+919000000001": NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending at the carrier."),
        "+918000000002": NumberStatus(STATE_READY),
    })
    _use(monkeypatch, carrier)
    monkeypatch.setattr(router, "register_outbound_number", no_trunk)
    monkeypatch.setattr(router, "get_provider", lambda key: carrier)
    flagged = await router.purchase_phone_number(router.PurchaseRequest(number="+919000000001", provider="a"), Db())
    assert flagged.warning and "cannot make calls yet" in flagged.warning and "KYC pending at the carrier." in flagged.warning
    fine = await router.purchase_phone_number(router.PurchaseRequest(number="+918000000002", provider="a"), Db())
    assert fine.warning is None  # a normal number gets no new text


# ---------- campaigns ----------


class _Campaign:
    agent_id = "agent-1"


def test_a_campaign_is_refused_when_its_outbound_number_cannot_call_yet(monkeypatch):
    monkeypatch.setattr(campaigns_router, "resolve_outbound_caller_number", lambda db, agent_id: "+919000000001")
    monkeypatch.setattr(number_status, "blocking_status_sync", lambda n: NumberStatus(STATE_VERIFICATION_REQUIRED, "KYC pending."))
    with pytest.raises(HTTPException) as e:
        campaigns_router._check_outbound_number_ready(None, _Campaign())
    assert e.value.status_code == 409 and "+919000000001" in e.value.detail and "KYC pending." in e.value.detail


def test_a_campaign_is_allowed_when_the_number_is_fine_unknown_or_missing(monkeypatch):
    monkeypatch.setattr(campaigns_router, "resolve_outbound_caller_number", lambda db, agent_id: "+918000000002")
    monkeypatch.setattr(number_status, "blocking_status_sync", lambda n: None)
    campaigns_router._check_outbound_number_ready(None, _Campaign())
    monkeypatch.setattr(campaigns_router, "resolve_outbound_caller_number", lambda db, agent_id: None)
    campaigns_router._check_outbound_number_ready(None, _Campaign())  # no outbound number mapped: not this check's job
