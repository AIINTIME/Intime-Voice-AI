"""Account > Audit Logs, the API behind the screen (app/routers/audit_logs.py).

  * Admin only: a User gets 403 on every route, with or without page access
  * a company sees its own rows only, never another company's and never the rows that belong to no company
  * filters (person, category, outcome, action, text, dates), newest first, paged by sequence number
  * the CSV export: same filter, formulas defused, a byte order mark for Excel, and the export is itself logged
  * verify: the answer of the database function is passed on, a missing function is a 503 and never a false "ok", and the check is logged
The hash chain itself needs PostgreSQL and was tested on the develop database (PRD 3.82). Runs the real routes on in-memory SQLite."""

import csv
import io
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import sqlalchemy as sa
from sqlalchemy import MetaData, select

from app.models.app_audit_log import AppAuditLog
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.models.user import User
from app.routers import audit_logs
from app.services import audit

from test_agent_tab_caps import _secret, env  # noqa: F401  (fixtures are used by name)

OTHER = uuid.UUID("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")
NOW = datetime(2026, 12, 9, 10, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def audit_table(env):
    md = MetaData()
    copy = AppAuditLog.__table__.to_metadata(md)
    for col in copy.columns:
        col.server_default = None
    md.create_all(env.maker.kw["bind"], tables=[copy])


@pytest.fixture()
def audit_on(env, monkeypatch):
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", env.maker)


def add(env, seq, action="user.created", tenant=DEFAULT_TENANT_ID, minutes=0, **over):
    fields = dict(tenant_id=tenant, seq=seq, occurred_at=NOW + timedelta(minutes=minutes), action=action, category=action.split(".")[0],
                  actor_type="user", outcome="success", row_hash=f"{seq:064d}")
    fields.update(over)
    with env.maker() as s:
        s.add(AppAuditLog(id=uuid.uuid4(), **fields))
        s.commit()


def get(env, path="", headers=None, **params):
    return env.client.get("/api/audit-logs" + path, params=params, headers=headers or env.admin)


def seqs(response):
    return [e["seq"] for e in response.json()["entries"]]


def test_a_user_cannot_use_any_audit_route_even_with_every_page(env):
    user = env.person("cara", {"settings.main": "edit", "dashboard.main": "edit"})
    for path in ("", "/filters", "/verify", "/export"):
        assert get(env, path, headers=user).status_code == 403, path


def test_login_is_required(env):
    assert env.client.get("/api/audit-logs").status_code in (401, 403)


def test_an_admin_sees_only_their_own_company_newest_first(env):
    with env.maker() as s:
        s.add(Tenant(id=OTHER, name="Other", slug="other", status="active"))
        s.commit()
    for seq in (1, 2, 3):
        add(env, seq)
    add(env, 1, tenant=OTHER, action="secret.other")
    add(env, 1, tenant=None, action="auth.login_failed")
    response = get(env)
    assert response.status_code == 200
    assert seqs(response) == [3, 2, 1]
    assert all(e["action"] == "user.created" for e in response.json()["entries"])


def test_the_screen_never_returns_the_hash_chain_input_beyond_the_row_hash_or_unrelated_fields(env):
    add(env, 1, actor_email="ann@x.com", source_ip="203.0.0.0/16", details={"a": 1})
    entry = get(env).json()["entries"][0]
    assert entry["rowHash"] == f"{1:064d}" and entry["sourceIp"] == "203.0.0.0/16" and entry["details"] == {"a": 1}
    assert "prevHash" not in entry and "tenantId" not in entry


def test_paging_by_sequence_number(env):
    for seq in range(1, 8):
        add(env, seq)
    first = get(env, limit=3).json()
    assert [e["seq"] for e in first["entries"]] == [7, 6, 5] and first["nextBeforeSeq"] == 5
    second = get(env, limit=3, before_seq=first["nextBeforeSeq"]).json()
    assert [e["seq"] for e in second["entries"]] == [4, 3, 2] and second["nextBeforeSeq"] == 2
    last = get(env, limit=3, before_seq=2).json()
    assert [e["seq"] for e in last["entries"]] == [1] and last["nextBeforeSeq"] is None
    assert get(env, limit=0).status_code == 422 and get(env, limit=500).status_code == 422


def test_filters(env):
    person = uuid.uuid4()
    add(env, 1, "auth.login", actor_user_id=person, actor_email="ann@x.com", minutes=0)
    add(env, 2, "auth.login_failed", outcome="failure", minutes=10)
    add(env, 3, "tool.deleted", actor_user_id=person, actor_email="ann@x.com", entity_id="abc-123", minutes=20)
    add(env, 4, "retention.changed", outcome="refused", minutes=30)
    assert seqs(get(env, actor=str(person))) == [3, 1]
    assert seqs(get(env, category="auth")) == [2, 1]
    assert seqs(get(env, outcome="failure")) == [2] and seqs(get(env, outcome="refused")) == [4]
    assert seqs(get(env, action="login")) == [2, 1]
    assert seqs(get(env, search="abc-123")) == [3] and seqs(get(env, search="ann@")) == [3, 1]
    assert seqs(get(env, **{"from": (NOW + timedelta(minutes=5)).isoformat(), "to": (NOW + timedelta(minutes=25)).isoformat()})) == [3, 2]
    assert get(env, outcome="maybe").status_code == 422


def test_a_search_text_is_literal_not_a_wildcard(env):
    add(env, 1, "auth.login")
    add(env, 2, "tool.deleted")
    assert seqs(get(env, search="%")) == [] and seqs(get(env, search="_")) == []


def test_the_filter_lists_only_this_companys_categories_and_people(env):
    person = uuid.uuid4()
    add(env, 1, "auth.login", actor_user_id=person, actor_email="ann@x.com")
    add(env, 2, "tool.deleted")
    add(env, 1, "billing.paid", tenant=OTHER, actor_user_id=uuid.uuid4(), actor_email="spy@other.com")
    body = get(env, "/filters").json()
    assert body["categories"] == ["auth", "tool"] and body["outcomes"] == ["success", "refused", "failure"]
    assert body["actors"] == [{"userId": str(person), "email": "ann@x.com"}]


# ---------- export ----------

def test_the_export_is_a_csv_with_the_same_filter_and_defuses_formulas(env, audit_on):
    add(env, 1, "auth.login", actor_email="=HYPERLINK(\"http://evil\")", reason="+cmd")
    add(env, 2, "tool.deleted", actor_email="ann@x.com", details={"name": "invoice"})
    response = env.client.get("/api/audit-logs/export", params={"category": "auth"}, headers=env.admin)
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].startswith('attachment; filename="audit-log-') and response.headers["x-rows-truncated"] == "false"
    assert response.text.startswith("﻿")
    rows = list(csv.DictReader(io.StringIO(response.text.lstrip("﻿"))))
    assert [r["seq"] for r in rows] == ["1"] and rows[0]["action"] == "auth.login"
    assert rows[0]["actorEmail"].startswith("'=") and rows[0]["reason"].startswith("'+")


def test_the_export_is_itself_logged_and_the_screen_list_is_not(env, audit_on):
    add(env, 1, "auth.login")
    get(env)
    with env.maker() as s:
        assert s.scalars(select(AppAuditLog).where(AppAuditLog.action == "audit.exported")).all() == []
    env.client.get("/api/audit-logs/export", params={"outcome": "success"}, headers=env.admin)
    with env.maker() as s:
        (row,) = s.scalars(select(AppAuditLog).where(AppAuditLog.action == "audit.exported")).all()
    assert row.actor_email == "admin@x.com" and row.tenant_id == DEFAULT_TENANT_ID
    assert row.details == {"rows": 1, "truncated": False, "filters": {"outcome": "success"}}


def test_an_export_stops_at_the_limit_and_says_so(env, monkeypatch):
    monkeypatch.setattr(audit_logs, "EXPORT_LIMIT", 2)
    for seq in (1, 2, 3):
        add(env, seq)
    response = env.client.get("/api/audit-logs/export", headers=env.admin)
    assert response.headers["x-rows-truncated"] == "true"
    assert [r["seq"] for r in csv.DictReader(io.StringIO(response.text.lstrip("﻿")))] == ["3", "2"]


# ---------- verify ----------

def test_verify_passes_on_the_answer_and_logs_it(env, audit_on, monkeypatch):
    seen = {}

    def fake(db, tenant_id, from_seq, to_seq):
        seen["args"] = (tenant_id, from_seq, to_seq)
        return {"ok": True, "checked": 5, "head_seq": 5, "head_hash": "ab" * 32, "first_bad_seq": None, "reason": None}

    monkeypatch.setattr(audit_logs, "run_verify", fake)
    response = env.client.get("/api/audit-logs/verify", headers=env.admin)
    assert response.status_code == 200
    assert response.json() == {"ok": True, "checked": 5, "headSeq": 5, "headHash": "ab" * 32, "firstBadSeq": None, "reason": None}
    assert seen["args"] == (DEFAULT_TENANT_ID, 1, None)  # the company comes from the login
    with env.maker() as s:
        (row,) = s.scalars(select(AppAuditLog).where(AppAuditLog.action == "audit.verified")).all()
    assert row.outcome == "success" and row.details["checked"] == 5


def test_a_broken_chain_is_reported_and_logged_as_a_failure(env, audit_on, monkeypatch):
    monkeypatch.setattr(audit_logs, "run_verify", lambda *a: {"ok": False, "checked": 1, "head_seq": 1, "head_hash": "x", "first_bad_seq": 2, "reason": "the row was changed after it was written"})
    body = env.client.get("/api/audit-logs/verify", headers=env.admin).json()
    assert body["ok"] is False and body["firstBadSeq"] == 2
    with env.maker() as s:
        (row,) = s.scalars(select(AppAuditLog).where(AppAuditLog.action == "audit.verified")).all()
    assert row.outcome == "failure" and row.details["firstBadSeq"] == 2


def test_verify_without_the_database_function_is_a_503_never_a_false_ok(env):
    response = env.client.get("/api/audit-logs/verify", headers=env.admin)  # SQLite has no app_audit_verify
    assert response.status_code == 503
