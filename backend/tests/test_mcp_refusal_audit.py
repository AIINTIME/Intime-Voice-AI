"""A refused MCP call is recorded under the company the token belonged to, never under "no company".

Before, such a row named no tenant and the database default quietly filed it under Intime. There is no default any more, so a
revoked connection's refusal is written under ITS company, and a token nobody ever issued writes no row at all (it has no
company; it is only logged). Runs on in-memory SQLite (tenants, MCP connections, the audit log)."""

import asyncio
import datetime as dt
import os
import uuid

import pytest
from sqlalchemy import DefaultClause, MetaData, create_engine, event, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.mcp_server import server  # noqa: E402
from app.mcp_server.groups import hash_token  # noqa: E402
from app.services import audit  # noqa: E402
from app.models.app_audit_log import AppAuditLog  # noqa: E402
from app.models.mcp_connection import McpConnection  # noqa: E402
from app.models.tenant import Tenant  # noqa: E402

A, B = uuid.uuid4(), uuid.uuid4()


def _give_an_id(mapper, connection, target):  # noqa: ARG001
    """PostgreSQL makes the id (gen_random_uuid()); SQLite cannot, so the test supplies it."""
    if target.id is None:
        target.id = uuid.uuid4()


@pytest.fixture()
def maker(monkeypatch):
    for model in (McpConnection, AppAuditLog):
        event.listen(model, "before_insert", _give_an_id)
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, McpConnection.__table__, AppAuditLog.__table__):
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
        s.add(McpConnection(tenant_id=B, name="B's old connection", token_prefix="mcp_b", token_hash=hash_token("b-revoked-token"), groups=["calls"],
                            revoked_at=dt.datetime.now(dt.timezone.utc)))
        s.commit()
    monkeypatch.setattr(server, "SessionLocal", m)
    monkeypatch.setattr(audit, "ENABLED", True)  # off in unit tests (tests/conftest.py); these tests are about the row
    monkeypatch.setattr(audit, "_open_session", m)
    yield m
    for model in (McpConnection, AppAuditLog):
        event.remove(model, "before_insert", _give_an_id)


def _call(token):
    server._bearer_token = lambda ctx: token  # noqa: SLF001
    return asyncio.run(server._run("calls", "list_calls", None, lambda db: {}))


@pytest.fixture(autouse=True)
def _restore_token_reader():
    original = server._bearer_token
    yield
    server._bearer_token = original


def test_a_revoked_connection_is_refused_and_recorded_under_its_own_company(maker):
    with pytest.raises(ValueError, match="no longer valid"):
        _call("b-revoked-token")
    with maker() as s:
        rows = s.scalars(select(AppAuditLog)).all()
    assert len(rows) == 1
    assert rows[0].tenant_id == B and rows[0].outcome == "refused" and rows[0].actor_type == "mcp" and "B's old connection" in rows[0].actor_label
    assert rows[0].action == "mcp.list_calls"


def test_a_token_nobody_issued_is_refused_and_writes_no_row(maker):
    with pytest.raises(ValueError, match="no longer valid"):
        _call("never-issued-token")
    with pytest.raises(ValueError, match="no longer valid"):
        _call("")
    with maker() as s:
        assert s.scalars(select(AppAuditLog)).all() == []  # no company to file it under
