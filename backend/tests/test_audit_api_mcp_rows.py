"""Phase 4 of the application audit log: public-API and MCP calls are written to `app_audit_log`, not to `api_audit_log`.

`api_audit_log` is frozen (no new writes, nothing dropped). These tests cover
  * `write_audit` (services/api_keys.py): how the old arguments map onto the new columns, and that it never raises into a request;
  * the Developers > Audit Logs list and the MCP "Connected Clients" list: new rows and old rows merged, one company only.
Runs on in-memory SQLite with real sessions."""

import datetime as dt
import os
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import DefaultClause, MetaData, create_engine, event, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.models.api_key import ApiAuditLog  # noqa: E402
from app.models.app_audit_log import AppAuditLog  # noqa: E402
from app.models.mcp_connection import McpConnection  # noqa: E402
from app.models.tenant import Tenant  # noqa: E402
from app.routers import developer_api_keys as dev_keys  # noqa: E402
from app.routers import developer_mcp as dev_mcp  # noqa: E402
from app.services import api_keys as ak  # noqa: E402
from app.services import audit  # noqa: E402

A, B = uuid.uuid4(), uuid.uuid4()
NOW = dt.datetime.now(dt.timezone.utc)


def _give_an_id(mapper, connection, target):  # noqa: ARG001
    if target.id is None:
        target.id = uuid.uuid4()


@pytest.fixture()
def maker(monkeypatch):
    for model in (McpConnection, ApiAuditLog):
        event.listen(model, "before_insert", _give_an_id)
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, McpConnection.__table__, ApiAuditLog.__table__, AppAuditLog.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    m = sessionmaker(bind=engine)
    with m() as s:
        s.add_all([Tenant(id=A, name="A Co", slug="a-co", status="active"), Tenant(id=B, name="B Co", slug="b-co", status="active")])
        s.commit()
    monkeypatch.setattr(audit, "ENABLED", True)  # off in unit tests (tests/conftest.py)
    monkeypatch.setattr(audit, "_open_session", m)
    yield m
    for model in (McpConnection, ApiAuditLog):
        event.remove(model, "before_insert", _give_an_id)


def _write(maker, company=A, **kw):
    defaults = dict(actor_type="api_key", actor_id=str(uuid.uuid4()), label="CRM Sync", action="GET /api/v1/calls")
    defaults.update(kw)
    with maker() as s:
        s.info["tenant_id"] = company
        ak.write_audit(s, **defaults)
        s.commit()


def _rows(maker):
    with maker() as s:
        return s.query(AppAuditLog).order_by(AppAuditLog.seq).all()


# ------------------------------------------------------------------------------- write_audit


def test_an_api_key_call_is_one_api_call_row_under_its_company(maker):
    key_id = str(uuid.uuid4())
    _write(maker, actor_id=key_id, ip="203.0.113.7")
    (row,) = _rows(maker)
    assert (row.action, row.category, row.actor_type, row.actor_label) == ("api.call", "api", "api_key", "CRM Sync")
    assert (row.outcome, row.entity_type, row.entity_id, row.tenant_id) == ("success", "api_key", key_id, A)
    assert row.source_ip == "203.0.0.0/16"  # masked, never the full address
    assert row.actor_user_id is None


@pytest.mark.parametrize("status,outcome", [("ok", "success"), ("denied", "refused"), ("error", "failure")])
def test_status_maps_to_outcome_and_detail_to_reason(maker, status, outcome):
    _write(maker, status=status, detail="missing scope read:calls")
    (row,) = _rows(maker)
    assert row.outcome == outcome and row.reason == "missing scope read:calls"


def test_an_mcp_tool_call_is_filed_as_mcp_tool_with_a_clean_action_name(maker):
    _write(maker, actor_type="mcp", label="Cursor · Claude", action="List Calls!")
    (row,) = _rows(maker)
    assert row.action == "mcp.list_calls" and row.actor_type == "mcp" and row.entity_type == "mcp_connection"
    assert row.route is None  # a tool call has no route of its own


def test_an_unknown_actor_type_is_filed_as_system_not_dropped(maker):
    _write(maker, actor_type="something-else")
    (row,) = _rows(maker)
    assert row.actor_type == "system"


def test_nothing_is_written_when_the_audit_log_is_off(maker, monkeypatch):
    monkeypatch.setattr(audit, "ENABLED", False)
    _write(maker)
    assert _rows(maker) == []


def test_a_broken_audit_table_never_breaks_the_request_and_keeps_the_callers_work(maker):
    with maker() as s:
        s.execute(text("drop table app_audit_log"))
        s.commit()
    with maker() as s:
        s.info["tenant_id"] = A
        s.add(ApiAuditLog(id=uuid.uuid4(), tenant_id=A, ts=NOW, actor_type="api_key", actor_label="kept", action="x", status="ok"))
        ak.write_audit(s, actor_type="api_key", actor_id="k", label="CRM Sync", action="GET /api/v1/calls")  # must not raise
        s.commit()
        assert s.query(ApiAuditLog).count() == 1  # the savepoint rolled back only the audit row


# ------------------------------------------------------------------------------- Developers > Audit Logs


def _old(maker, company, label, ts, actor_type="api_key", status="ok", action="GET /api/v1/calls"):
    with maker() as s:
        s.add(ApiAuditLog(id=uuid.uuid4(), tenant_id=company, ts=ts, actor_type=actor_type, actor_label=label, action=action, status=status))
        s.commit()


def _list(maker, company=A, **kw):
    with maker() as s:
        s.info["tenant_id"] = company
        return dev_keys.get_audit_log(limit=kw.get("limit", 100), actor_type=kw.get("actor_type"), db=s).entries


def test_the_list_merges_new_and_old_rows_newest_first_in_the_old_shape(maker):
    _old(maker, A, "old key", NOW - dt.timedelta(days=30))
    _write(maker, label="new key", status="denied", detail="missing scope read:calls")
    entries = _list(maker)
    assert [e.actor_label for e in entries] == ["new key", "old key"]
    assert (entries[0].status, entries[0].detail, entries[0].actor_type) == ("denied", "missing scope read:calls", "api_key")
    assert entries[1].status == "ok"


def test_an_mcp_row_shows_its_tool_name_and_the_filter_and_limit_apply(maker):
    _write(maker, actor_type="mcp", label="Cursor", action="list_calls")
    _write(maker, label="key")
    assert [e.action for e in _list(maker, actor_type="mcp")] == ["list_calls"]
    assert len(_list(maker, limit=1)) == 1


def test_another_companys_rows_are_never_listed(maker):
    _write(maker, company=B, label="B's key")
    _old(maker, B, "B's old key", NOW)
    _write(maker, company=A, label="A's key")
    assert [e.actor_label for e in _list(maker, A)] == ["A's key"]


def test_no_company_bound_lists_nothing_from_the_new_table(maker):
    _write(maker, company=A, label="A's key")
    with maker() as s:  # no tenant bound at all
        assert dev_keys.get_audit_log(limit=100, actor_type=None, db=s).entries == []


# ------------------------------------------------------------------------------- MCP Connected Clients


def _clients(maker, company=A):
    with maker() as s:
        s.info["tenant_id"] = company
        out = dev_mcp._config(s, SimpleNamespace(base_url="http://testserver/"))
        return {c.label: c.tool_calls_7d for c in out.clients}


def test_connected_clients_add_new_and_old_calls_of_the_same_client(maker):
    _write(maker, actor_type="mcp", label="Cursor", action="list_calls")
    _write(maker, actor_type="mcp", label="Cursor", action="list_agents")
    _old(maker, A, "Cursor", NOW - dt.timedelta(days=1), actor_type="mcp", action="list_calls")
    _old(maker, A, "Old client", NOW - dt.timedelta(days=2), actor_type="mcp", action="list_calls")
    _old(maker, A, "Too old", NOW - dt.timedelta(days=30), actor_type="mcp", action="list_calls")
    assert _clients(maker) == {"Cursor": 3, "Old client": 1}


def test_connected_clients_skip_a_revoked_connection_and_other_companies(maker):
    revoked = uuid.uuid4()
    with maker() as s:
        s.add(McpConnection(id=revoked, tenant_id=A, name="gone", token_prefix="mcp_x", token_hash="h", groups=[], revoked_at=NOW))
        s.commit()
    _write(maker, actor_type="mcp", actor_id=str(revoked), label="gone", action="list_calls")
    _write(maker, actor_type="mcp", label="live", action="list_calls")
    _write(maker, company=B, actor_type="mcp", label="B's client", action="list_calls")
    assert _clients(maker, A) == {"live": 1}
