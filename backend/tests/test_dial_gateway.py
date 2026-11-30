"""The dial gateway (app/services/dial_gateway.py): the do-not-call check every outbound call passes before the carrier.

Real SQLite tables, a fake carrier. Nothing here dials anyone."""

import asyncio
import logging
import os
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from sqlalchemy import JSON, DefaultClause, MetaData, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.models.contact import Contact  # noqa: E402
from app.models.do_not_call import DoNotCallNumber  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import User  # noqa: E402
from app.routers import outbound, scheduled_calls  # noqa: E402
from app.services import dial_gateway, livekit_dispatch  # noqa: E402
from app.services.dial_gateway import DialRefused, DialTicket, GatewayBypass  # noqa: E402

OTHER = uuid.uuid4()
PRIYA = "+91 98765 43210"


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Contact.__table__, DoNotCallNumber.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
        if copy.name == "contacts":
            copy.c.tags.type = JSON()  # SQLite has no ARRAY
            copy.c.tags.server_default = DefaultClause(text("'[]'"))
    md.create_all(engine)
    with sessionmaker(bind=engine)() as s:
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Sharma Traders", slug="sharma", status="active"))
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme", status="active"))
        s.commit()
        yield s


@pytest.fixture(autouse=True)
def _mode_off(monkeypatch):
    monkeypatch.setattr(settings, "dial_gateway_mode", "off")


def _mode(monkeypatch, mode):
    monkeypatch.setattr(settings, "dial_gateway_mode", mode)


def _list(db, phone=PRIYA, tenant=DEFAULT_TENANT_ID, reason="requested"):
    row = dial_gateway.add_number(db, tenant_id=tenant, phone=phone, reason=reason)
    db.commit()
    return row


def _contact(db, phone, *, flagged=True, deleted=False, tenant=DEFAULT_TENANT_ID):
    c = Contact(
        id=uuid.uuid4(), tenant_id=tenant, name="Priya", phone=phone, dnd_status="flagged" if flagged else "clear",
        deleted_at=datetime.now(timezone.utc) if deleted else None,
    )
    db.add(c)
    db.commit()
    return c


def _authorize(db, phone=PRIYA, tenant=DEFAULT_TENANT_ID, origin="test"):
    return dial_gateway.authorize(db, tenant_id=tenant, phone=phone, origin=origin)


# ---------------------------------------------------------------- the three modes

def test_off_checks_nothing_and_never_touches_the_database():
    db = MagicMock()
    ticket = _authorize(db)
    assert ticket.mode == "off" and ticket.phone_digits == "919876543210"
    assert db.method_calls == []


def test_enforce_refuses_a_number_on_the_list(db, monkeypatch):
    _list(db)
    _mode(monkeypatch, "enforce")
    with pytest.raises(DialRefused) as e:
        _authorize(db)
    assert e.value.reason == dial_gateway.REASON_LIST and "do-not-call" in e.value.message


def test_enforce_allows_a_number_that_is_not_listed(db, monkeypatch):
    _list(db)
    _mode(monkeypatch, "enforce")
    ticket = _authorize(db, "+91 98765 43211")  # last digit differs
    assert ticket.mode == "enforce" and ticket.phone_digits == "919876543211"


def test_shadow_logs_what_it_would_refuse_but_lets_the_call_through(db, monkeypatch, caplog):
    _list(db)
    _mode(monkeypatch, "shadow")
    with caplog.at_level(logging.WARNING, logger="dial_gateway"):
        ticket = _authorize(db, origin="scheduler")
    assert ticket.mode == "shadow"
    assert "DIAL_GATEWAY_SHADOW_WOULD_REFUSE" in caplog.text and "origin=scheduler" in caplog.text


def test_logs_never_hold_the_full_number(db, monkeypatch, caplog):
    _list(db)
    _mode(monkeypatch, "enforce")
    with caplog.at_level(logging.INFO, logger="dial_gateway"), pytest.raises(DialRefused):
        _authorize(db)
    assert "***3210" in caplog.text
    assert "9876543210" not in caplog.text and "919876543210" not in caplog.text


# ---------------------------------------------------------------- number formats

@pytest.mark.parametrize("variant", ["+91 98765 43210", "919876543210", "9876543210", "+91-98765-43210", "098765 43210", "(+91) 98765.43210"])
def test_every_way_of_writing_the_same_number_is_refused(db, monkeypatch, variant):
    _list(db, "+91 98765 43210")
    _mode(monkeypatch, "enforce")
    with pytest.raises(DialRefused):
        _authorize(db, variant)


def test_a_different_number_is_not_refused(db, monkeypatch):
    _list(db)
    _mode(monkeypatch, "enforce")
    _authorize(db, "+91 98765 00000")
    _authorize(db, "+1 415 555 0111")


def test_an_unreadable_number_is_refused_in_enforce_and_allowed_when_off(db, monkeypatch):
    assert _authorize(db, "not a number").phone_digits == ""
    _mode(monkeypatch, "enforce")
    with pytest.raises(DialRefused) as e:
        _authorize(db, "not a number")
    assert e.value.reason == dial_gateway.REASON_INVALID


# ---------------------------------------------------------------- tenants stay apart

def test_one_tenants_list_never_blocks_another_tenant(db, monkeypatch):
    _list(db, tenant=DEFAULT_TENANT_ID)
    _mode(monkeypatch, "enforce")
    _authorize(db, tenant=OTHER)  # Acme may call this number
    with pytest.raises(DialRefused):
        _authorize(db, tenant=DEFAULT_TENANT_ID)


# ---------------------------------------------------------------- history, removal and the old contact flag

def test_removing_a_number_allows_it_again_and_keeps_the_history(db, monkeypatch):
    row = _list(db)
    _mode(monkeypatch, "enforce")
    with pytest.raises(DialRefused):
        _authorize(db)
    dial_gateway.remove_number(db, row=row, reason="Customer asked to be called again")
    db.commit()
    _authorize(db)
    kept = db.scalar(select(DoNotCallNumber))
    assert kept is not None and kept.removed_at is not None and kept.removal_reason == "Customer asked to be called again"
    dial_gateway.add_number(db, tenant_id=DEFAULT_TENANT_ID, phone=PRIYA, reason="requested")  # back on the list
    db.commit()
    assert len(db.scalars(select(DoNotCallNumber)).all()) == 1  # same row re-activated, not a duplicate
    with pytest.raises(DialRefused):
        _authorize(db)


def test_a_flagged_contact_blocks_even_with_no_list_entry(db, monkeypatch):
    _contact(db, "+91 98765 43210")
    _mode(monkeypatch, "enforce")
    with pytest.raises(DialRefused) as e:
        _authorize(db)
    assert e.value.reason == dial_gateway.REASON_CONTACT


def test_an_erased_contact_stays_blocked(db, monkeypatch):
    """The gap this fixes: deleting Priya's contact used to remove her do-not-call protection."""
    _contact(db, "+91 98765 43210", deleted=True)
    _mode(monkeypatch, "enforce")
    with pytest.raises(DialRefused):
        _authorize(db)


def test_a_clear_contact_does_not_block(db, monkeypatch):
    _contact(db, "+91 98765 43210", flagged=False)
    _mode(monkeypatch, "enforce")
    _authorize(db)


def test_flagging_a_contact_puts_the_number_on_the_list_and_clearing_removes_only_its_own_entry(db):
    dial_gateway.sync_contact_flag(db, tenant_id=DEFAULT_TENANT_ID, phone=PRIYA, flagged=True)
    db.commit()
    assert db.scalar(select(DoNotCallNumber)).reason == "contact_flagged"
    dial_gateway.sync_contact_flag(db, tenant_id=DEFAULT_TENANT_ID, phone=PRIYA, flagged=False)
    db.commit()
    assert db.scalar(select(DoNotCallNumber)).removed_at is not None
    # A number someone put on the list by hand stays when a contact switch is cleared.
    _list(db, "+91 90000 11111", reason="requested")
    dial_gateway.sync_contact_flag(db, tenant_id=DEFAULT_TENANT_ID, phone="+91 90000 11111", flagged=False)
    db.commit()
    manual = db.scalar(select(DoNotCallNumber).where(DoNotCallNumber.phone_digits == "919000011111"))
    assert manual.removed_at is None


# ---------------------------------------------------------------- when the check itself breaks

def test_enforce_fails_closed_when_the_check_breaks(monkeypatch, caplog):
    broken = MagicMock()
    broken.scalar.side_effect = RuntimeError("database is down")
    _mode(monkeypatch, "enforce")
    with caplog.at_level(logging.ERROR, logger="dial_gateway"), pytest.raises(DialRefused) as e:
        _authorize(broken)
    assert e.value.reason == dial_gateway.REASON_ERROR and "DIAL_GATEWAY_ERROR" in caplog.text


def test_shadow_does_not_stop_a_call_when_the_check_breaks(monkeypatch):
    broken = MagicMock()
    broken.scalar.side_effect = RuntimeError("database is down")
    _mode(monkeypatch, "shadow")
    assert _authorize(broken).mode == "shadow"


# ---------------------------------------------------------------- the carrier door

def test_the_carrier_refuses_a_call_with_no_ticket(monkeypatch):
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", MagicMock(side_effect=AssertionError("reached the carrier")))
    with pytest.raises(TypeError):  # ticket is a required keyword
        asyncio.run(livekit_dispatch.place_call("+919876543210", uuid.uuid4()))
    with pytest.raises(GatewayBypass):
        asyncio.run(livekit_dispatch.place_call("+919876543210", uuid.uuid4(), ticket=None))
    with pytest.raises(GatewayBypass):
        asyncio.run(livekit_dispatch.place_call("+919876543210", uuid.uuid4(), ticket="a string"))


def test_a_ticket_for_another_number_is_refused(monkeypatch):
    monkeypatch.setattr(livekit_dispatch, "build_lk_api", MagicMock(side_effect=AssertionError("reached the carrier")))
    ticket = DialTicket.unchecked("+91 11111 11111")
    with pytest.raises(GatewayBypass):
        asyncio.run(livekit_dispatch.place_call("+919876543210", uuid.uuid4(), ticket=ticket))
    with pytest.raises(GatewayBypass):
        livekit_dispatch.place_call_sync("+919876543210", uuid.uuid4(), ticket=ticket)


def test_the_right_ticket_gets_through_to_the_carrier(monkeypatch):
    class Reached(Exception):
        pass

    monkeypatch.setattr(livekit_dispatch, "build_lk_api", MagicMock(side_effect=Reached()))
    with pytest.raises(Reached):  # past the ticket check, into the carrier code
        asyncio.run(livekit_dispatch.place_call("+91 98765 43210", uuid.uuid4(), ticket=DialTicket.unchecked(PRIYA)))


# ---------------------------------------------------------------- the dial points

def test_outbound_endpoint_refuses_a_listed_number_before_a_slot_or_call_row_is_used(monkeypatch):
    caller = MagicMock(tenant_id=DEFAULT_TENANT_ID)
    monkeypatch.setattr(outbound, "_authorise_call", MagicMock())
    monkeypatch.setattr(
        outbound, "_authorise_dial", MagicMock(side_effect=DialRefused(dial_gateway.REASON_LIST, dial_gateway.DND_MESSAGE))
    )
    reserve = MagicMock()
    monkeypatch.setattr(outbound, "_reserve_and_create_call", reserve)
    monkeypatch.setattr(outbound.livekit_dispatch, "place_call", AsyncMock())
    payload = outbound.PlaceCallRequest(to="+919876543210", agent_id=None)
    with pytest.raises(HTTPException) as e:
        asyncio.run(outbound.trigger_outbound_call(payload, caller=caller))
    assert e.value.status_code == 403 and "do-not-call" in e.value.detail
    reserve.assert_not_called()
    outbound.livekit_dispatch.place_call.assert_not_called()


def test_outbound_endpoint_passes_the_ticket_to_the_carrier(monkeypatch):
    caller = MagicMock(tenant_id=DEFAULT_TENANT_ID)
    ticket = DialTicket.unchecked("+919876543210")
    monkeypatch.setattr(outbound, "_authorise_call", MagicMock())
    monkeypatch.setattr(outbound, "_authorise_dial", MagicMock(return_value=ticket))
    monkeypatch.setattr(outbound, "_reserve_and_create_call", MagicMock(return_value=uuid.uuid4()))
    monkeypatch.setattr(outbound, "_resolve_outbound_trunk_id", MagicMock(return_value=None))
    monkeypatch.setattr(outbound, "_store_vobiz_call_uuid", MagicMock())
    place = AsyncMock(return_value={"request_uuid": "abc"})
    monkeypatch.setattr(outbound.livekit_dispatch, "place_call", place)
    asyncio.run(outbound.trigger_outbound_call(outbound.PlaceCallRequest(to="+919876543210", agent_id=None), caller=caller))
    assert place.call_args.kwargs["ticket"] is ticket


def test_scheduled_call_now_is_refused_not_queued_and_nothing_is_dialled(monkeypatch):
    monkeypatch.setattr(
        scheduled_calls.dial_gateway, "authorize",
        MagicMock(side_effect=DialRefused(dial_gateway.REASON_LIST, dial_gateway.DND_MESSAGE)),
    )
    place = MagicMock()
    monkeypatch.setattr(scheduled_calls.livekit_dispatch, "place_call_sync", place)
    db = MagicMock()
    db.get.return_value = None
    result, dialed = scheduled_calls.dial_or_queue(
        db, agent_id=None, from_number=None, phone="+919876543210", contact_id=None, caller_name=None,
        immediate=True, scheduled_at=None, dialed_this_request=0,
    )
    assert result.status == "failed" and "do-not-call" in result.error and dialed == 0
    place.assert_not_called()
    db.add.assert_not_called()  # not even queued
