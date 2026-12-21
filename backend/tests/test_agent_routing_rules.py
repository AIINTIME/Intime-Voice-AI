"""Mock-based logic tests for the Agent Routing Rules redesign (no real DB or LiveKit calls) —
covers the one real technical constraint (at most one enabled inbound rule per number), the
provision/deprovision branching in _reprovision, and the "must have an outbound rule before
placing a call" enforcement added to outbound.py / scheduled_calls.py / scheduler.py.
"""

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.routers import agent_routing_rules as arr

pytestmark = pytest.mark.usefixtures("legacy_tenancy", "no_call_authorisation")

from app.models.tenant import DEFAULT_TENANT_ID  # noqa: E402
from app.services.api_keys import CallCaller  # noqa: E402

_CALLER = CallCaller(tenant_id=DEFAULT_TENANT_ID)


def _rule(**kw):
    defaults = dict(
        id=uuid.uuid4(),
        agent_id=uuid.uuid4(),
        phone_number_id=uuid.uuid4(),
        direction="inbound",
        enabled=True,
        livekit_inbound_trunk_id=None,
        livekit_dispatch_rule_id=None,
    )
    defaults.update(kw)
    rule = MagicMock()
    for k, v in defaults.items():
        setattr(rule, k, v)
    return rule


def _phone(**kw):
    defaults = dict(id=uuid.uuid4(), number="+15551234567", label="Test", enabled=True, deleted_at=None)
    defaults.update(kw)
    phone = MagicMock()
    for k, v in defaults.items():
        setattr(phone, k, v)
    return phone


def test_conflicting_inbound_rule_true_when_another_enabled_inbound_rule_exists():
    db = MagicMock()
    db.scalar.return_value = _rule()  # a matching row is found
    assert arr._conflicting_inbound_rule(db, uuid.uuid4(), exclude_rule_id=None) is True


def test_conflicting_inbound_rule_false_when_none_found():
    db = MagicMock()
    db.scalar.return_value = None
    assert arr._conflicting_inbound_rule(db, uuid.uuid4(), exclude_rule_id=None) is False


def test_conflicting_inbound_rule_excludes_self_on_update():
    """update_rule passes its own rule_id as exclude_rule_id — verifies the where-clause building
    doesn't blow up and still delegates the actual exclusion to the query (mocked here), i.e. the
    call signature contract update_rule relies on stays intact."""
    db = MagicMock()
    db.scalar.return_value = None
    rule_id = uuid.uuid4()
    result = arr._conflicting_inbound_rule(db, uuid.uuid4(), exclude_rule_id=rule_id)
    assert result is False
    assert db.scalar.called


@pytest.mark.asyncio
async def test_reprovision_provisions_for_enabled_inbound_rule_on_enabled_number(monkeypatch):
    rule = _rule(direction="inbound", enabled=True)
    phone = _phone(enabled=True)
    db = MagicMock()

    provision_mock = AsyncMock(return_value=("trunk-1", "dispatch-1"))
    deprovision_mock = AsyncMock()
    monkeypatch.setattr(arr, "provision_inbound_number", provision_mock)
    monkeypatch.setattr(arr, "deprovision_inbound_number", deprovision_mock)

    await arr._reprovision(db, rule, phone)

    provision_mock.assert_awaited_once_with(number=phone.number, routing_rule_id=rule.id, label=phone.label)
    deprovision_mock.assert_not_awaited()
    assert rule.livekit_inbound_trunk_id == "trunk-1"
    assert rule.livekit_dispatch_rule_id == "dispatch-1"


@pytest.mark.asyncio
async def test_reprovision_skips_provisioning_for_outbound_rule(monkeypatch):
    rule = _rule(direction="outbound", enabled=True, livekit_inbound_trunk_id=None, livekit_dispatch_rule_id=None)
    phone = _phone(enabled=True)
    db = MagicMock()

    provision_mock = AsyncMock()
    deprovision_mock = AsyncMock()
    monkeypatch.setattr(arr, "provision_inbound_number", provision_mock)
    monkeypatch.setattr(arr, "deprovision_inbound_number", deprovision_mock)

    await arr._reprovision(db, rule, phone)

    provision_mock.assert_not_awaited()
    deprovision_mock.assert_not_awaited()


@pytest.mark.asyncio
async def test_reprovision_skips_provisioning_for_disabled_rule_but_tears_down_existing(monkeypatch):
    rule = _rule(direction="inbound", enabled=False, livekit_inbound_trunk_id="old-trunk", livekit_dispatch_rule_id="old-rule")
    phone = _phone(enabled=True)
    db = MagicMock()

    provision_mock = AsyncMock()
    deprovision_mock = AsyncMock()
    monkeypatch.setattr(arr, "provision_inbound_number", provision_mock)
    monkeypatch.setattr(arr, "deprovision_inbound_number", deprovision_mock)

    await arr._reprovision(db, rule, phone)

    deprovision_mock.assert_awaited_once_with(trunk_id="old-trunk", dispatch_rule_id="old-rule")
    provision_mock.assert_not_awaited()
    assert rule.livekit_inbound_trunk_id is None
    assert rule.livekit_dispatch_rule_id is None


@pytest.mark.asyncio
async def test_reprovision_skips_provisioning_when_number_itself_disabled(monkeypatch):
    rule = _rule(direction="inbound", enabled=True, livekit_inbound_trunk_id=None, livekit_dispatch_rule_id=None)
    phone = _phone(enabled=False)
    db = MagicMock()

    provision_mock = AsyncMock()
    monkeypatch.setattr(arr, "provision_inbound_number", provision_mock)
    monkeypatch.setattr(arr, "deprovision_inbound_number", AsyncMock())

    await arr._reprovision(db, rule, phone)

    provision_mock.assert_not_awaited()


def _create_db(phone, same=None):
    """db for create_rule: agent + phone exist; the first db.scalar() (same agent/number/direction) is `same`, later ones the agent name."""
    db = MagicMock()
    db.get.side_effect = lambda model, id_: phone if model.__name__ == "PhoneNumber" else object()
    db.scalar.side_effect = [same, "Other Agent"]
    return db


@pytest.mark.asyncio
async def test_create_rule_rejects_inbound_when_another_agent_has_it_and_names_that_agent(monkeypatch):
    from fastapi import HTTPException

    from app.schemas.agent_routing_rule import AgentRoutingRuleCreate

    phone = _phone()
    db = _create_db(phone, same=None)
    monkeypatch.setattr(arr, "_existing_inbound_rule", lambda *a, **kw: _rule(agent_id=uuid.uuid4()))

    payload = AgentRoutingRuleCreate(agent_id=uuid.uuid4(), phone_number_id=phone.id, direction="inbound", enabled=True)
    with pytest.raises(HTTPException) as exc:
        await arr.create_rule(payload, db)
    assert exc.value.status_code == 409
    assert "Other Agent" in exc.value.detail


@pytest.mark.asyncio
async def test_create_rule_same_agent_repeat_returns_existing_rule_without_duplicate(monkeypatch):
    from app.schemas.agent_routing_rule import AgentRoutingRuleCreate

    phone = _phone()
    agent_id = uuid.uuid4()
    existing = _rule(agent_id=agent_id, phone_number_id=phone.id, livekit_inbound_trunk_id="t", livekit_dispatch_rule_id="d")
    db = _create_db(phone, same=existing)
    monkeypatch.setattr(arr, "_carrier_ready", AsyncMock(return_value=None))
    monkeypatch.setattr(arr, "_to_out", lambda db_, rule: rule)

    payload = AgentRoutingRuleCreate(agent_id=agent_id, phone_number_id=phone.id, direction="inbound", enabled=True)
    assert await arr.create_rule(payload, db) is existing
    db.add.assert_not_called()


@pytest.mark.asyncio
async def test_create_rule_same_agent_unprovisioned_row_gets_provisioned(monkeypatch):
    from app.schemas.agent_routing_rule import AgentRoutingRuleCreate

    phone = _phone()
    agent_id = uuid.uuid4()
    existing = _rule(agent_id=agent_id, phone_number_id=phone.id)  # saved earlier, never reached LiveKit
    db = _create_db(phone, same=existing)
    monkeypatch.setattr(arr, "_carrier_ready", AsyncMock(return_value=None))
    reprov = AsyncMock()
    monkeypatch.setattr(arr, "_reprovision", reprov)
    monkeypatch.setattr(arr, "_to_out", lambda db_, rule: rule)

    payload = AgentRoutingRuleCreate(agent_id=agent_id, phone_number_id=phone.id, direction="inbound", enabled=True)
    await arr.create_rule(payload, db)
    reprov.assert_awaited_once()


@pytest.mark.asyncio
async def test_create_rule_provisioning_failure_leaves_no_row_behind(monkeypatch):
    from fastapi import HTTPException

    from app.schemas.agent_routing_rule import AgentRoutingRuleCreate

    phone = _phone()
    db = _create_db(phone, same=None)
    monkeypatch.setattr(arr, "_existing_inbound_rule", lambda *a, **kw: None)
    monkeypatch.setattr(arr, "_reprovision", AsyncMock(side_effect=RuntimeError("livekit down")))

    payload = AgentRoutingRuleCreate(agent_id=uuid.uuid4(), phone_number_id=phone.id, direction="inbound", enabled=True)
    with pytest.raises(HTTPException) as exc:
        await arr.create_rule(payload, db)
    assert exc.value.status_code == 502 and "livekit down" in exc.value.detail
    db.delete.assert_called_once()  # the just-created row is removed again


@pytest.mark.asyncio
async def test_create_rule_allows_conflict_free_outbound_rule_sharing_a_number(monkeypatch):
    from app.schemas.agent_routing_rule import AgentRoutingRuleCreate

    phone = _phone()
    db = _create_db(phone, same=None)
    monkeypatch.setattr(arr, "_carrier_ready", AsyncMock(return_value=None))
    monkeypatch.setattr(arr, "_existing_inbound_rule", lambda *a, **kw: (_ for _ in ()).throw(AssertionError("must not check conflict for outbound")))
    monkeypatch.setattr(arr, "_reprovision", AsyncMock())
    monkeypatch.setattr(arr, "_to_out", lambda db_, rule: rule)

    payload = AgentRoutingRuleCreate(agent_id=uuid.uuid4(), phone_number_id=phone.id, direction="outbound", enabled=True)
    assert await arr.create_rule(payload, db) is not None
    db.add.assert_called_once()


@pytest.mark.asyncio
async def test_delete_rule_removes_the_row_even_if_livekit_cleanup_fails(monkeypatch):
    rule = _rule(livekit_inbound_trunk_id="t", livekit_dispatch_rule_id="d")
    db = MagicMock()
    db.get.return_value = rule
    monkeypatch.setattr(arr, "deprovision_inbound_number", AsyncMock(side_effect=RuntimeError("no credentials")))

    await arr.delete_rule(rule.id, db)

    db.delete.assert_called_once_with(rule)
    db.commit.assert_called()


def test_resolve_outbound_caller_number_none_without_agent_id():
    from app.services.livekit_inbound import resolve_outbound_caller_number

    db = MagicMock()
    assert resolve_outbound_caller_number(db, None) is None
    db.scalar.assert_not_called()


@pytest.mark.asyncio
async def test_trigger_outbound_call_blocks_agent_with_no_outbound_rule(monkeypatch):
    from fastapi import HTTPException

    from app.routers import outbound
    from app.schemas.telephony import PlaceCallRequest

    monkeypatch.setattr(outbound, "_resolve_outbound_caller_number", lambda caller, agent_id, to=None: None)
    reserve_mock = MagicMock()
    monkeypatch.setattr(outbound, "_reserve_and_create_call", reserve_mock)

    payload = PlaceCallRequest(to="+15559998888", agent_id=str(uuid.uuid4()))

    with pytest.raises(HTTPException) as exc:
        await outbound.trigger_outbound_call(payload, caller=_CALLER)
    assert exc.value.status_code == 400
    reserve_mock.assert_not_called()  # doomed request must never reserve a call slot / create a Call row


@pytest.mark.asyncio
async def test_trigger_outbound_call_allows_agentless_calls_through(monkeypatch):
    from app.routers import outbound
    from app.schemas.telephony import PlaceCallRequest

    resolve_mock = MagicMock()
    monkeypatch.setattr(outbound, "_resolve_outbound_caller_number", resolve_mock)
    monkeypatch.setattr(outbound, "_reserve_and_create_call", lambda caller, agent_id: uuid.uuid4())
    monkeypatch.setattr(
        outbound.livekit_dispatch, "place_call", AsyncMock(return_value={"request_uuid": "abc"})
    )
    monkeypatch.setattr(outbound, "_store_vobiz_call_uuid", MagicMock())

    payload = PlaceCallRequest(to="+15559998888", agent_id=None)
    result = await outbound.trigger_outbound_call(payload, caller=_CALLER)

    resolve_mock.assert_not_called()  # no agent_id at all -> enforcement doesn't apply
    assert result is not None


def test_scheduler_leaves_pending_when_agent_has_no_outbound_rule(monkeypatch):
    from app.services import scheduler as sch

    db = MagicMock()
    sc = MagicMock(id=uuid.uuid4(), agent_id=uuid.uuid4(), status="pending")

    monkeypatch.setattr(sch, "resolve_outbound_caller_number", lambda db_, agent_id: None)
    monkeypatch.setattr(sch, "reap_stale_active_call", MagicMock())
    monkeypatch.setattr(sch, "reserve_call_slot", lambda db_: True)
    monkeypatch.setattr(sch, "SessionLocal", lambda: db)

    query_mock = MagicMock()
    # The scheduler skips a call it can't dial this round and asks for the next one (the second
    # query adds a "not in skipped" filter); a real database would return nothing else here.
    query_mock.filter.return_value.order_by.return_value.first.side_effect = [sc, None]
    query_mock.filter.return_value.filter.return_value.order_by.return_value.first.side_effect = [None]
    db.query.return_value = query_mock

    place_call_mock = MagicMock()
    monkeypatch.setattr(sch.livekit_dispatch, "place_call_sync", place_call_mock)

    sch._place_due_calls()

    place_call_mock.assert_not_called()
    db.rollback.assert_called()


@pytest.mark.asyncio
async def test_reprovision_removes_the_new_livekit_line_if_saving_its_ids_fails(monkeypatch):
    rule = _rule(direction="inbound", enabled=True)
    phone = _phone(enabled=True)
    db = MagicMock()
    db.commit.side_effect = [None, RuntimeError("connection closed")]  # first commit ends the transaction, second saves ids
    monkeypatch.setattr(arr, "provision_inbound_number", AsyncMock(return_value=("trunk-9", "dispatch-9")))
    deprov = AsyncMock()
    monkeypatch.setattr(arr, "deprovision_inbound_number", deprov)

    with pytest.raises(RuntimeError):
        await arr._reprovision(db, rule, phone)
    deprov.assert_awaited_once_with(trunk_id="trunk-9", dispatch_rule_id="dispatch-9")



# ---------- carrier step after a mapping is saved ----------


def _carrier_phone(provider="vobiz", enabled=True):
    return _phone(provider=provider, enabled=enabled, number="+918064269926")


@pytest.mark.asyncio
async def test_carrier_ready_inbound_attaches_the_number_at_its_carrier(monkeypatch):
    provider = MagicMock()
    provider.attach_inbound = AsyncMock(return_value=None)
    get = MagicMock(return_value=provider)
    monkeypatch.setattr(arr, "get_provider", get)

    assert await arr._carrier_ready(_rule(direction="inbound"), _carrier_phone("twilio")) is None
    get.assert_called_once_with("twilio")
    provider.attach_inbound.assert_awaited_once_with("+918064269926")


@pytest.mark.asyncio
async def test_carrier_ready_outbound_registers_the_number_on_the_livekit_outbound_trunk(monkeypatch):
    register = AsyncMock(return_value=None)
    monkeypatch.setattr(arr, "register_outbound_number", register)

    assert await arr._carrier_ready(_rule(direction="outbound"), _carrier_phone("vobiz")) is None
    register.assert_awaited_once_with("vobiz", "+918064269926")


@pytest.mark.asyncio
async def test_carrier_ready_skips_manual_numbers_and_disabled_rules(monkeypatch):
    monkeypatch.setattr(arr, "get_provider", MagicMock(side_effect=AssertionError("must not be called")))
    monkeypatch.setattr(arr, "register_outbound_number", AsyncMock(side_effect=AssertionError("must not be called")))

    assert await arr._carrier_ready(_rule(direction="inbound"), _carrier_phone(provider=None)) is None
    assert await arr._carrier_ready(_rule(direction="inbound", enabled=False), _carrier_phone()) is None
    assert await arr._carrier_ready(_rule(direction="outbound"), _carrier_phone(enabled=False)) is None


@pytest.mark.asyncio
async def test_carrier_ready_failure_becomes_a_warning_not_an_error(monkeypatch):
    provider = MagicMock()
    provider.attach_inbound = AsyncMock(side_effect=RuntimeError("boom"))
    monkeypatch.setattr(arr, "get_provider", MagicMock(return_value=provider))

    warning = await arr._carrier_ready(_rule(direction="inbound"), _carrier_phone())
    assert warning and "boom" in warning


@pytest.mark.asyncio
async def test_create_rule_returns_the_carrier_warning(monkeypatch):
    from app.schemas.agent_routing_rule import AgentRoutingRuleCreate

    phone = _phone()
    db = _create_db(phone, same=None)
    monkeypatch.setattr(arr, "_existing_inbound_rule", lambda *a, **kw: None)
    monkeypatch.setattr(arr, "_reprovision", AsyncMock())
    monkeypatch.setattr(arr, "_carrier_ready", AsyncMock(return_value="attach it in Vobiz"))
    monkeypatch.setattr(arr, "_to_out", lambda db_, rule: rule)

    payload = AgentRoutingRuleCreate(agent_id=uuid.uuid4(), phone_number_id=phone.id, direction="inbound", enabled=True)
    out = await arr.create_rule(payload, db)
    assert out.warning == "attach it in Vobiz"
