"""Phase 5: work that runs without a signed-in user keeps tenants apart. DB-free; the real-database behaviour is also proven by
the end-to-end run against PostgreSQL (see PRD.md 3.62)."""

import os
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.livekit import worker  # noqa: E402
from app.models.call import Call  # noqa: E402
from app.services import integration_events as ie  # noqa: E402
from app.services import scheduler as sch  # noqa: E402
from app.tenant_guard import ACTOR_KEY, TENANT_KEY, bind_session, bound_to, unbind_session  # noqa: E402

A, B = uuid.uuid4(), uuid.uuid4()
SCHEDULERS = {A: uuid.uuid4(), B: uuid.uuid4()}  # the person who scheduled each tenant's call


def _sql(stmt) -> str:
    return str(stmt.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))


# ---------------------------------------------------------------- the binding helpers

def test_bound_to_binds_for_one_unit_of_work_and_puts_the_session_back():
    session = SimpleNamespace(info={})
    with bound_to(session, A, B):
        assert session.info[TENANT_KEY] == A and session.info[ACTOR_KEY] == B
    assert session.info == {}

    bind_session(session, B)
    with bound_to(session, A):
        assert session.info[TENANT_KEY] == A
    assert session.info[TENANT_KEY] == B  # restored to what it was before, not cleared


def test_bound_to_with_no_tenant_changes_nothing():
    session = SimpleNamespace(info={TENANT_KEY: A})
    with bound_to(session, None):
        assert session.info[TENANT_KEY] == A
    assert session.info[TENANT_KEY] == A


def test_unbind_session_forgets_the_tenant():
    session = SimpleNamespace(info={})
    bind_session(session, A, B)
    unbind_session(session)
    assert session.info == {}


# ---------------------------------------------------------------- integration events

def _integration(tenant_id):
    return SimpleNamespace(
        id=uuid.uuid4(), tenant_id=tenant_id, enabled=True, events=list(ie.EVENT_TYPES), agent_ids=[], include_transcript=False
    )


def test_matching_integrations_only_asks_for_the_calls_own_tenant():
    db = MagicMock()
    db.scalars.return_value.all.return_value = []
    ie.matching_integrations(db, SimpleNamespace(tenant_id=A, agent_id=uuid.uuid4()), ie.EVENT_CALL_ENDED)
    sql = _sql(db.scalars.call_args.args[0])
    assert "integrations.tenant_id" in sql and str(A) in sql  # an integration of no agents means "every agent of THIS tenant"


def test_a_queued_delivery_carries_its_integrations_tenant():
    integration = _integration(B)
    db = MagicMock()
    db.scalars.return_value.all.return_value = [integration]
    db.execute.return_value.first.return_value = (uuid.uuid4(),)
    call = SimpleNamespace(
        id=uuid.uuid4(), tenant_id=B, agent_id=None, contact_id=None, direction="outbound", disposition="completed",
        started_at=datetime(2026, 11, 2, tzinfo=timezone.utc), ended_at=None, duration_sec=1, breach_tags=[], recording_url=None,
        ad_hoc_caller_name=None, ad_hoc_caller_phone=None, extracted_data=None, evaluation_result=None, transcript=None,
        campaign_id=None, lead_temperature=None, lead_reason=None, lead_source=None, lead_converted_at=None, vobiz_call_uuid=None,
    )
    assert ie.emit_call_ended(db, call) == 1
    inserted = db.execute.call_args.args[0]
    assert inserted.compile(dialect=postgresql.dialect()).params["tenant_id"] == B  # a raw insert is not stamped by the session


def test_ticket_events_go_only_to_the_tickets_tenant_and_are_stamped():
    mine, other = _integration(A), _integration(B)
    mine.kind = other.kind = "webhook"
    mine.events = other.events = ["ticket.created"]
    db = MagicMock()
    db.scalars.return_value.all.return_value = [mine]  # what the tenant-filtered query returns
    added = []
    db.add.side_effect = added.append
    assert ie.emit_ticket_event(db, "ticket.created", {"ticket": {}}, A) == 1
    assert "integrations.tenant_id" in _sql(db.scalars.call_args.args[0]) and str(A) in _sql(db.scalars.call_args.args[0])
    assert added[0].tenant_id == A


# ---------------------------------------------------------------- the voice worker

class _Query:
    def __init__(self):
        self.filters = []

    def filter(self, *clauses):
        self.filters.extend(clauses)
        return self

    def first(self):
        return None

    def all(self):
        # Contact PII encryption: _find_contact_by_phone falls back to this for the
        # pii_encrypted=True subset once both indexed-SQL lookups (via .first() above) miss.
        return []


def _contact_filters(tenant_id):
    q = _Query()
    db = SimpleNamespace(query=lambda model: q)
    worker._find_contact_by_phone(db, "+919876543210", tenant_id)
    return " ".join(_sql(c) for c in q.filters)


def test_an_inbound_caller_is_only_matched_against_the_numbers_own_tenant():
    text = _contact_filters(A)
    assert "contacts.tenant_id" in text and str(A) in text


def test_without_a_tenant_the_contact_match_is_unchanged():
    assert "tenant_id" not in _contact_filters(None)


# ---------------------------------------------------------------- the scheduler

class _FakeQuery:
    def __init__(self, rows):
        self.rows = list(rows)

    def filter(self, *a):
        return self

    def order_by(self, *a):
        return self

    def first(self):
        return self.rows[0] if self.rows else None


class _FakeDB:
    def __init__(self, scheduled):
        self.info = {}
        self.scheduled = scheduled
        self.calls = []
        self.tenant_while_placing = []

    def query(self, model):
        return _FakeQuery([r for r in self.scheduled if r.status == "pending"])

    def get(self, model, key):
        return SimpleNamespace(id=key)

    def add(self, obj):
        if isinstance(obj, Call):
            obj.id = obj.id or uuid.uuid4()
            self.calls.append(obj)

    flush = commit = rollback = close = lambda self: None


def test_the_scheduler_creates_each_call_in_the_scheduled_rows_tenant(monkeypatch):
    rows = [
        SimpleNamespace(
            id=uuid.uuid4(), tenant_id=tenant, agent_id=uuid.uuid4(), phone="+91", caller_phone="+91", caller_name=None, context=None,
            contact_id=None, status="pending", error=None, call_id=None, scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=i + 1),
            scheduled_by_user_id=SCHEDULERS[tenant],
        )
        for i, tenant in enumerate((A, B))
    ]
    db = _FakeDB(rows)
    monkeypatch.setattr(sch, "SessionLocal", lambda: db)
    monkeypatch.setattr(sch.time, "sleep", lambda s: None)
    monkeypatch.setattr(sch, "reap_stale_active_call", lambda d: None)
    monkeypatch.setattr(sch, "reserve_call_slot", lambda d: True)
    monkeypatch.setattr(sch, "within_outbound_window", lambda agent, now=None: True)
    monkeypatch.setattr(sch, "resolve_outbound_caller_number", lambda d, agent_id: "+910000000000")
    monkeypatch.setattr(sch, "resolve_outbound_trunk_id", lambda d, n: "trunk")
    monkeypatch.setattr(sch, "emit_call_ended", lambda d, call: None)

    def place(**kw):
        db.tenant_while_placing.append(db.info.get(TENANT_KEY))  # the session is bound to the row's tenant while it dials
        return {"request_uuid": "x"}

    monkeypatch.setattr(sch.livekit_dispatch, "place_call_sync", place)

    sch._place_due_calls()

    assert sorted(c.tenant_id for c in db.calls) == sorted([A, B])  # each call is stamped with ITS row's tenant
    assert {c.tenant_id: c.placed_by_user_id for c in db.calls} == SCHEDULERS  # and carries the person who scheduled it
    assert sorted(db.tenant_while_placing) == sorted([A, B])
    assert db.info == {}  # and the session is left unbound


# ---------------------------------------------------------------- the voice runtime's tool loading

def test_an_agent_only_loads_tools_of_its_own_tenant():
    """A tool id saved on an agent that belongs to another tenant is never loaded: a tool carries a webhook URL and secret headers."""
    from app.livekit import agent_session

    seen = []
    db = SimpleNamespace(scalars=lambda stmt: seen.append(stmt) or SimpleNamespace(all=lambda: []))
    agent_row = SimpleNamespace(tenant_id=A, tool_configs=[{"toolId": str(uuid.uuid4()), "enabled": True}])
    assert agent_session.build_custom_tools(agent_row, db, session=None) == []
    sql = _sql(seen[0])
    assert "tools.tenant_id" in sql and str(A) in sql
