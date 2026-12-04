"""Scheduler: an agent whose outbound window is closed must not block other agents' due calls.

No database at all: the real `_place_due_calls` loop runs against a small in-memory fake session,
with slot reservation, caller-number lookup and LiveKit dispatch stubbed out.
"""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.models.call import Call
from app.models.scheduled_call import ScheduledCall
from app.services import scheduler as sch


class FakeQuery:
    def __init__(self, rows):
        self.rows = list(rows)

    def filter(self, *clauses):
        for c in clauses:
            op = getattr(getattr(c, "operator", None), "__name__", "")
            if op in ("not_in_op", "notin_op"):
                excluded = set(c.right.value)
                self.rows = [r for r in self.rows if r.id not in excluded]
        return self

    def order_by(self, *_):
        self.rows.sort(key=lambda r: r.scheduled_at)
        return self

    def first(self):
        return self.rows[0] if self.rows else None


class FakeDB:
    def __init__(self, scheduled, agents):
        self.info = {}  # a real session carries one (the tenant the scheduler binds it to)
        self.scheduled = scheduled
        self.agents = agents
        self.calls = []

    def query(self, model):
        assert model is ScheduledCall
        # only "pending and due" rows are ever returned, as the real filter would
        return FakeQuery([r for r in self.scheduled if r.status == "pending"])

    def get(self, model, key):
        return self.agents.get(key)

    def add(self, obj):
        if isinstance(obj, Call):
            obj.id = obj.id or uuid.uuid4()
            self.calls.append(obj)

    def flush(self):
        pass

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


def _sc(agent_id, phone, minutes_ago):
    return SimpleNamespace(
        id=uuid.uuid4(), tenant_id=uuid.uuid4(), agent_id=agent_id, phone=phone, caller_phone=phone, caller_name=None, context=None,
        contact_id=None, status="pending", error=None, call_id=None, scheduled_by_user_id=None,
        scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=minutes_ago),
    )


@pytest.fixture
def env(monkeypatch):
    placed = []
    holder = {}
    monkeypatch.setattr(sch, "SessionLocal", lambda: holder["db"])
    monkeypatch.setattr(sch.time, "sleep", lambda s: None)
    monkeypatch.setattr(sch, "reap_stale_active_call", lambda db: None)
    monkeypatch.setattr(sch, "reserve_call_slot", lambda db: True)
    monkeypatch.setattr(sch, "resolve_outbound_caller_number", lambda db, agent_id: "+910000000000")
    monkeypatch.setattr(sch, "resolve_outbound_trunk_id", lambda db, n: "trunk")
    monkeypatch.setattr(sch, "emit_call_ended", lambda db, call: None)
    monkeypatch.setattr(
        sch.livekit_dispatch, "place_call_sync", lambda **kw: placed.append(kw["to"]) or {"request_uuid": "x"}
    )
    return holder, placed


def _agents(*ids):
    return {i: SimpleNamespace(id=i) for i in ids}


def test_closed_agent_does_not_block_later_agents(env, monkeypatch):
    holder, placed = env
    closed, open_ = uuid.uuid4(), uuid.uuid4()
    first = _sc(closed, "+911", 10)   # earliest, but its agent's window is closed
    second = _sc(open_, "+912", 5)    # later, unrestricted agent
    third = _sc(closed, "+913", 2)
    holder["db"] = FakeDB([first, second, third], _agents(closed, open_))
    monkeypatch.setattr(sch, "within_outbound_window", lambda agent, now=None: agent.id != closed)

    sch._place_due_calls()

    assert placed == ["+912"]  # went out despite sitting behind a blocked call
    assert second.status == "placed"
    assert first.status == "pending" and third.status == "pending"  # wait for their own window
    assert len(holder["db"].calls) == 1


def test_everything_closed_dials_nothing_and_terminates(env, monkeypatch):
    holder, placed = env
    a = uuid.uuid4()
    rows = [_sc(a, f"+91{i}", i + 1) for i in range(5)]
    holder["db"] = FakeDB(rows, _agents(a))
    monkeypatch.setattr(sch, "within_outbound_window", lambda agent, now=None: False)

    sch._place_due_calls()  # must return, not loop forever

    assert placed == []
    assert all(r.status == "pending" for r in rows)


def test_agent_without_outbound_number_does_not_block_others(env, monkeypatch):
    holder, placed = env
    nonumber, ok = uuid.uuid4(), uuid.uuid4()
    holder["db"] = FakeDB([_sc(nonumber, "+911", 9), _sc(ok, "+912", 3)], _agents(nonumber, ok))
    monkeypatch.setattr(sch, "within_outbound_window", lambda agent, now=None: True)
    monkeypatch.setattr(sch, "resolve_outbound_caller_number", lambda db, agent_id: None if agent_id == nonumber else "+910000000000")

    sch._place_due_calls()

    assert placed == ["+912"]
