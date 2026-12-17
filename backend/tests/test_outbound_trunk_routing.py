"""Mock-based tests for per-carrier outbound trunk selection: a number bought from a carrier with a
configured LiveKit outbound trunk dials out through THAT trunk; everything else (manually added
numbers, Vobiz, no mapping) keeps using the default trunk. No real DB or LiveKit calls.
"""

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, create_autospec

import pytest
from livekit.api.sip_service import SipService

from app.config import settings
from app.routers import phone_numbers as pn
from app.services.dial_gateway import DialTicket
from app.schemas.phone_number import PurchaseRequest
from app.services import livekit_dispatch
from app.services import livekit_inbound as li
from app.services.livekit_inbound import resolve_outbound_trunk_id
from app.services.number_providers.base import PurchaseResult

pytestmark = pytest.mark.usefixtures("legacy_tenancy", "no_call_authorisation")

from app.models.tenant import DEFAULT_TENANT_ID  # noqa: E402
from app.services.api_keys import CallCaller  # noqa: E402

_CALLER = CallCaller(tenant_id=DEFAULT_TENANT_ID)


def test_resolve_trunk_none_without_number_and_no_db_lookup():
    db = MagicMock()
    assert resolve_outbound_trunk_id(db, None) is None
    db.scalar.assert_not_called()


def test_resolve_trunk_uses_configured_trunk_for_the_numbers_carrier(monkeypatch):
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {"twilio": "ST_twilio"})
    db = MagicMock()
    db.scalar.return_value = "twilio"
    assert resolve_outbound_trunk_id(db, "+14155550100") == "ST_twilio"


def test_resolve_trunk_none_for_manually_added_number(monkeypatch):
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {"twilio": "ST_twilio"})
    db = MagicMock()
    db.scalar.return_value = None  # provider column is NULL
    assert resolve_outbound_trunk_id(db, "+917965854239") is None


def test_resolve_trunk_none_when_carrier_has_no_trunk_configured(monkeypatch):
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {})
    db = MagicMock()
    db.scalar.return_value = "twilio"
    assert resolve_outbound_trunk_id(db, "+14155550100") is None


def _fake_lk_api():
    lk = MagicMock()
    lk.sip.create_sip_participant = AsyncMock(return_value=MagicMock(participant_id="p-1"))
    lk.agent_dispatch.create_dispatch = AsyncMock()
    lk.aclose = AsyncMock()
    return lk


@pytest.mark.asyncio
async def test_place_call_dials_through_the_given_trunk(monkeypatch):
    lk = _fake_lk_api()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_sip_trunk_id", "ST_default")

    await livekit_dispatch.place_call(
        "+14155550111", uuid.uuid4(), ticket=DialTicket.unchecked("+14155550111"), from_number="+14155550100", trunk_id="ST_twilio"
    )

    request = lk.sip.create_sip_participant.call_args.args[0]
    assert request.sip_trunk_id == "ST_twilio"


@pytest.mark.asyncio
async def test_place_call_falls_back_to_default_trunk(monkeypatch):
    lk = _fake_lk_api()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_sip_trunk_id", "ST_default")

    await livekit_dispatch.place_call(
        "+14155550111", uuid.uuid4(), ticket=DialTicket.unchecked("+14155550111"), from_number="+917965854239"
    )

    request = lk.sip.create_sip_participant.call_args.args[0]
    assert request.sip_trunk_id == "ST_default"


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("9330415895", "+919330415895"),  # bare 10-digit Indian mobile, the real 2026-11-27 bug
        ("919330415895", "+919330415895"),  # 91-prefixed, no +
        ("+91 93304-15895", "+919330415895"),  # already E.164, just spaced/dashed
        ("0091 9330415895", "+919330415895"),  # "00" international prefix
        ("+14155550111", "+14155550111"),  # non-Indian E.164 passed through unchanged
        ("+971501234567", "+971501234567"),  # UAE (Aurevia), not assumed Indian
        ("+8801712345678", "+8801712345678"),  # Bangladesh (Dhaka office), not assumed Indian
    ],
)
def test_normalize_dial_number_accepts(raw, expected):
    assert livekit_dispatch.normalize_dial_number(raw) == expected


@pytest.mark.parametrize("raw", ["12345", "not a number", "", "123456", "+9199999999999999999"])
def test_normalize_dial_number_rejects(raw):
    with pytest.raises(ValueError):
        livekit_dispatch.normalize_dial_number(raw)


@pytest.mark.asyncio
async def test_place_call_normalizes_a_bare_indian_mobile_before_dialing(monkeypatch):
    lk = _fake_lk_api()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_sip_trunk_id", "ST_default")

    # The ticket is for the number as typed; place_call checks it first, then normalises the number it dials.
    await livekit_dispatch.place_call("9330415895", uuid.uuid4(), ticket=DialTicket.unchecked("9330415895"))

    request = lk.sip.create_sip_participant.call_args.args[0]
    assert request.sip_call_to == "+919330415895"


@pytest.mark.asyncio
async def test_place_call_rejects_an_undialable_number_without_calling_livekit(monkeypatch):
    lk = _fake_lk_api()
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", lambda: lk)

    with pytest.raises(ValueError):
        await livekit_dispatch.place_call("12345", uuid.uuid4(), ticket=DialTicket.unchecked("12345"))

    lk.sip.create_sip_participant.assert_not_called()


@pytest.mark.asyncio
async def test_trigger_outbound_call_passes_the_carriers_trunk(monkeypatch):
    from app.routers import outbound
    from app.schemas.telephony import PlaceCallRequest

    monkeypatch.setattr(outbound, "_resolve_outbound_caller_number", lambda caller, agent_id, to=None: "+14155550100")
    monkeypatch.setattr(outbound, "_check_outbound_window", lambda caller, agent_id: (True, None))
    monkeypatch.setattr(outbound, "_reserve_and_create_call", lambda caller, agent_id: uuid.uuid4())
    monkeypatch.setattr(outbound, "_resolve_outbound_trunk_id", lambda caller, number: "ST_twilio" if number == "+14155550100" else None)
    place_call = AsyncMock(return_value={"request_uuid": "abc"})
    monkeypatch.setattr(outbound.livekit_dispatch, "place_call", place_call)
    monkeypatch.setattr(outbound, "_store_vobiz_call_uuid", MagicMock())

    await outbound.trigger_outbound_call(PlaceCallRequest(to="+14155550111", agent_id=str(uuid.uuid4())), caller=_CALLER)

    assert place_call.call_args.kwargs["trunk_id"] == "ST_twilio"
    assert place_call.call_args.kwargs["from_number"] == "+14155550100"


# ---------------------------------------------------------------------------------------------
# Auto-registering bought numbers on the carrier's LiveKit outbound trunk (so "Buy -> Add Mapping"
# is the only per-number step, with no trip to the LiveKit dashboard).
# ---------------------------------------------------------------------------------------------


def _fake_trunk_api(fail: Exception | None = None):
    lk = MagicMock()
    # Autospec of the REAL SipService: a call with the wrong arguments raises TypeError, exactly as the real library does.
    # (A plain AsyncMock accepted anything, which is how the one-argument update_sip_outbound_trunk bug went unnoticed.)
    lk.sip = create_autospec(SipService, instance=True)
    lk.sip.update_outbound_trunk_fields.side_effect = fail
    lk.aclose = AsyncMock()
    return lk


@pytest.mark.asyncio
async def test_register_adds_the_number_as_a_delta_on_the_right_trunk(monkeypatch):
    lk = _fake_trunk_api()
    monkeypatch.setattr(li, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {"twilio": "ST_twilio"})

    assert await li.register_outbound_number("twilio", "+14155550100") is None

    call = lk.sip.update_outbound_trunk_fields.call_args
    assert call.args == ("ST_twilio",)
    # a delta (add), never a replace — existing numbers on the trunk must survive
    delta = call.kwargs["numbers"]
    assert list(delta.add) == ["+14155550100"] and not list(delta.remove) and not list(delta.set)
    lk.sip.update_sip_outbound_trunk.assert_not_called()  # the full-replace method is never used
    lk.sip.update_sip_outbound_trunk_fields.assert_not_called()  # nor the one that replaces the whole numbers list
    lk.aclose.assert_awaited_once()


def test_the_real_library_accepts_exactly_the_call_the_app_makes():
    """Offline guard against a library change: bind our call to the real method signature."""
    import inspect

    from livekit import api

    inspect.signature(SipService.update_outbound_trunk_fields).bind(
        None, "ST_x", numbers=api.ListUpdate(add=["+14155550100"])
    )


@pytest.mark.asyncio
async def test_register_does_nothing_without_a_configured_trunk(monkeypatch):
    build = MagicMock(side_effect=AssertionError("must not contact LiveKit"))
    monkeypatch.setattr(li, "build_lk_api", build)
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {"twilio": "ST_twilio"})

    assert await li.register_outbound_number("vobiz", "+917965854239") is None  # Vobiz uses the default trunk
    assert await li.register_outbound_number(None, "+917965854239") is None
    build.assert_not_called()


@pytest.mark.asyncio
async def test_register_failure_becomes_a_warning_not_an_exception(monkeypatch):
    lk = _fake_trunk_api(fail=RuntimeError("livekit is down"))
    monkeypatch.setattr(li, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {"twilio": "ST_twilio"})

    warning = await li.register_outbound_number("twilio", "+14155550100")

    assert warning and "+14155550100" in warning and "LiveKit" in warning
    lk.aclose.assert_awaited_once()  # the client is always closed


@pytest.mark.asyncio
async def test_unregister_removes_the_number_and_never_raises(monkeypatch):
    lk = _fake_trunk_api()
    monkeypatch.setattr(li, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_outbound_trunk_ids", {"twilio": "ST_twilio"})

    await li.unregister_outbound_number("twilio", "+14155550100")
    delta = lk.sip.update_outbound_trunk_fields.call_args.kwargs["numbers"]
    assert list(delta.remove) == ["+14155550100"] and not list(delta.add)

    broken = _fake_trunk_api(fail=RuntimeError("boom"))
    monkeypatch.setattr(li, "build_lk_api", lambda: broken)
    await li.unregister_outbound_number("twilio", "+14155550100")  # must not raise


def _purchase_db():
    db = MagicMock()
    db.scalar.return_value = None  # not a duplicate

    def fill(obj):
        obj.id = uuid.uuid4()
        obj.enabled = True
        obj.created_at = obj.updated_at = datetime.now(timezone.utc)

    db.refresh.side_effect = fill
    return db


def _fake_provider(warning=None):
    provider = SimpleNamespace(key="twilio", label="Twilio", missing_config=lambda: [])
    provider.purchase = AsyncMock(return_value=PurchaseResult(number="+14155550100", provider_ref="PN1", warning=warning))
    return provider


@pytest.mark.asyncio
async def test_purchase_registers_the_number_on_livekit_and_merges_warnings(monkeypatch):
    monkeypatch.setattr(pn, "get_provider", lambda key, db=None: _fake_provider(warning="Bought, but adding it to your Twilio SIP trunk failed."))
    register = AsyncMock(return_value="Couldn't add it to the LiveKit outbound trunk automatically.")
    monkeypatch.setattr(pn, "register_outbound_number", register)

    result = await pn.purchase_phone_number(PurchaseRequest(number="+14155550100", provider="twilio"), db=_purchase_db())

    register.assert_awaited_once_with("twilio", "+14155550100")
    assert result.number.number == "+14155550100"  # still saved despite the warnings
    assert "Twilio SIP trunk failed" in result.warning and "LiveKit outbound trunk" in result.warning


@pytest.mark.asyncio
async def test_purchase_has_no_warning_when_everything_worked(monkeypatch):
    monkeypatch.setattr(pn, "get_provider", lambda key, db=None: _fake_provider())
    monkeypatch.setattr(pn, "register_outbound_number", AsyncMock(return_value=None))
    result = await pn.purchase_phone_number(PurchaseRequest(number="+14155550100", provider="twilio"), db=_purchase_db())
    assert result.warning is None


@pytest.mark.asyncio
async def test_deleting_a_bought_number_removes_it_from_the_trunk_but_a_manual_one_does_not(monkeypatch):
    unregister = AsyncMock()
    monkeypatch.setattr(pn, "unregister_outbound_number", unregister)

    for provider, expect_call in (("twilio", True), (None, False)):
        unregister.reset_mock()
        db = MagicMock()
        # Same mock object answers db.get() for both the PhoneNumber lookup and the recycle-bin-settings lookup;
        # telephony_enabled=False forces the immediate-purge path so this still exercises a real hard delete.
        db.get.return_value = SimpleNamespace(provider=provider, number="+14155550100", deleted_at=None, telephony_enabled=False)
        db.scalar.return_value = None  # no agent mappings left
        await pn.delete_phone_number(uuid.uuid4(), db=db)
        db.delete.assert_called_once()
        assert unregister.await_count == (1 if expect_call else 0), provider
        if expect_call:
            unregister.assert_awaited_once_with("twilio", "+14155550100")
