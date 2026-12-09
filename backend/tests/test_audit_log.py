"""The application audit log (app/services/audit.py, app/models/app_audit_log.py, migration d4e0a6c3f257).

What runs here is the PYTHON side, on in-memory SQLite: what is written, by whom, for which company, what is never written, and
that a failed audit write fails a change but not a refusal. The database side (seq, the hash chain, the append-only triggers,
app_audit_verify) needs PostgreSQL; it is tested on the develop database inside a rolled-back transaction (PRD 3.82).

  * record() joins the caller's transaction: rolled back with it, and fails closed
  * record_separately() has its own commit and never raises
  * the middleware: one row per change from a signed-in person, route template only, outcome by status, never for reads,
    never twice when a router already wrote its own row, never for the public API
  * sign-in, failed sign-in, sign-out, password change: written, and no password or token in any row
  * a session bound to a company reads only that company's rows
  * the migration and the model describe the same columns"""

import importlib.util
import json
import os
import re
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import MetaData, select
from sqlalchemy.orm import sessionmaker

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.database import get_db  # noqa: E402
from app.models.app_audit_log import AppAuditLog  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services import audit  # noqa: E402
from app.tenant_guard import bind_session  # noqa: E402

# The sign-in fixtures: the login tables on in-memory SQLite and a signed-in person.
from test_auth import _register, _secret, db  # noqa: E402,F401  (fixtures are used by name)

OTHER = uuid.UUID("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")
PASSWORD = "correct horse"
BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def audit_on(db, monkeypatch):
    """Switch the audit log on and give it its table, on the same in-memory database as the login tables."""
    md = MetaData()
    copy = AppAuditLog.__table__.to_metadata(md)
    for col in copy.columns:
        col.server_default = None
    md.create_all(db.get_bind(), tables=[copy])
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", sessionmaker(bind=db.get_bind()))
    return db


def rows(db, **where):
    db.rollback()
    stmt = select(AppAuditLog).order_by(AppAuditLog.occurred_at, AppAuditLog.id)
    for key, value in where.items():
        stmt = stmt.where(getattr(AppAuditLog, key) == value)
    return db.scalars(stmt).all()


def person(**over):
    base = dict(id=uuid.uuid4(), email="ann@example.com", role="admin", tenant_id=DEFAULT_TENANT_ID)
    base.update(over)
    return SimpleNamespace(**base)


# ---------- building a row ----------

@pytest.mark.parametrize("action", ["", "login", "Auth.Login", "auth.", ".login", "auth login", "auth.log-in"])
def test_an_action_must_be_dotted_lower_case(action):
    with pytest.raises(ValueError):
        audit.build_row(action)


def test_outcome_and_actor_type_are_checked():
    with pytest.raises(ValueError):
        audit.build_row("auth.login", outcome="maybe")
    with pytest.raises(ValueError):
        audit.build_row("auth.login", actor_type="robot")


def test_the_category_is_the_first_part_of_the_action_and_the_actor_comes_from_the_person():
    user = person()
    row = audit.build_row("retention.changed", user=user, entity_type="company", entity_id=DEFAULT_TENANT_ID)
    assert row.category == "retention"
    assert (row.actor_user_id, row.actor_email, row.actor_role, row.tenant_id) == (user.id, "ann@example.com", "admin", DEFAULT_TENANT_ID)
    assert row.entity_id == str(DEFAULT_TENANT_ID) and row.outcome == "success" and row.actor_type == "user"


def test_a_system_or_key_actor_has_no_user_id():
    row = audit.build_row("api.called", user=person(), actor_type="api_key", actor_label="key abc")
    assert row.actor_user_id is None and row.actor_label == "key abc"


def test_secret_looking_keys_are_hidden_at_any_depth():
    cleaned = audit.clean_details({"password": "p", "newPassword": "q", "Authorization": "Bearer x", "apiKey": "k", "ok": 1,
                                   "nested": {"refresh_token": "t", "name": "n"}, "list": [{"secret": "s"}]})
    assert cleaned["password"] == cleaned["newPassword"] == cleaned["Authorization"] == cleaned["apiKey"] == "[hidden]"
    assert cleaned["nested"] == {"refresh_token": "[hidden]", "name": "n"}
    assert cleaned["list"] == [{"secret": "[hidden]"}] and cleaned["ok"] == 1


def test_long_text_and_long_lists_are_cut_and_odd_types_become_text():
    cleaned = audit.clean_details({"t": "x" * 1000, "l": list(range(80)), "u": uuid.uuid4(), "deep": {"a": {"b": {"c": {"d": {"e": 1}}}}}})
    assert len(cleaned["t"]) == 300 and cleaned["t"].endswith("…")
    assert len(cleaned["l"]) == 51 and cleaned["l"][-1] == "... 30 more"
    assert isinstance(cleaned["u"], str)
    assert cleaned["deep"]["a"]["b"]["c"] == "[nested]"


def test_details_that_are_too_big_are_replaced_by_their_key_list():
    big = {f"k{i}": "y" * 290 for i in range(45)}
    cleaned = audit.clean_details(big)
    assert cleaned["truncated"] is True and "k0" in cleaned["keys"]


@pytest.mark.parametrize("value,expected", [
    ("203.0.113.9", "203.0.0.0/16"), ("10.255.255.255", "10.255.0.0/16"), (" 192.168.1.20 ", "192.168.0.0/16"),
    ("2001:db8:abcd:12:3456:789a:bcde:f012", "2001:db8:abcd::/48"), ("::ffff:203.0.113.9", "203.0.0.0/16"),
    ("unknown", None), ("1.2.3.4, 5.6.7.8", None), ("", None), (None, None),
])
def test_the_stored_address_is_the_network_never_the_full_address(value, expected):
    assert audit.mask_ip(value) == expected


@pytest.mark.parametrize("value,expected", [("10.1.2.3", "10.1.2.3"), (" 2001:db8::1 ", "2001:db8::1"), ("unknown", None), ("1.2.3.4, 5.6.7.8", None), ("", None), (None, None)])
def test_only_a_real_ip_address_is_kept(value, expected):
    assert audit.valid_ip(value) == expected


# ---------- writing ----------

def test_record_joins_the_callers_transaction_and_goes_when_it_rolls_back(db):
    audit.record(db, "user.created", user=person(), entity_type="user", entity_id="u1", details={"role": "user"})
    assert db.scalar(select(AppAuditLog.action)) == "user.created"  # visible inside the transaction
    db.rollback()
    assert rows(db) == []


def test_record_commits_with_the_change(db):
    audit.record(db, "user.created", user=person(), details={"role": "user"})
    db.commit()
    (row,) = rows(db)
    assert row.details == {"role": "user"} and row.tenant_id == DEFAULT_TENANT_ID


def test_record_fails_closed_so_the_change_cannot_commit_without_its_row(db, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("audit table broken")

    monkeypatch.setattr(db, "flush", boom)
    with pytest.raises(RuntimeError):
        audit.record(db, "user.created", user=person())


def test_record_separately_has_its_own_commit_and_survives_the_callers_rollback(db):
    assert audit.record_separately("access.denied", user=person(), outcome="refused", reason="access_view_only") is True
    db.rollback()
    (row,) = rows(db)
    assert (row.action, row.outcome, row.reason) == ("access.denied", "refused", "access_view_only")


def test_record_separately_never_raises(monkeypatch):
    def broken():
        raise RuntimeError("no database")

    monkeypatch.setattr(audit, "_open_session", broken)
    assert audit.record_separately("access.denied", user=person(), outcome="refused") is False
    assert audit.record_separately("Bad Action") is False  # a malformed action is logged, not raised


def test_nothing_is_written_when_auditing_is_off(db, monkeypatch):
    monkeypatch.setattr(audit, "ENABLED", False)
    assert audit.record(db, "user.created", user=person()) is None
    assert audit.record_separately("user.created", user=person()) is False
    assert rows(db) == []


def test_a_session_bound_to_a_company_sees_only_that_companys_rows(db):
    audit.record(db, "user.created", user=person())
    audit.record(db, "user.created", user=person(tenant_id=OTHER), tenant_id=OTHER)
    audit.record(db, "auth.login_failed", outcome="failure")  # no company at all
    db.commit()
    assert len(rows(db)) == 3
    bind_session(db, DEFAULT_TENANT_ID)
    try:
        seen = db.scalars(select(AppAuditLog)).all()
    finally:
        db.info.clear()
    assert [r.tenant_id for r in seen] == [DEFAULT_TENANT_ID]


# ---------- the middleware ----------

@pytest.fixture()
def mini(audit_on):
    """A small app with the real middleware. /act/{thing} is a change by a signed-in person; the routes say what they do."""
    app = FastAPI()
    app.add_middleware(audit.AuditMiddleware)
    user = person()

    @app.post("/api/things/{thing_id}")
    def change(thing_id: str):
        audit.note_actor(user)
        return {"ok": True}

    @app.get("/api/things/{thing_id}")
    def read(thing_id: str):
        audit.note_actor(user)
        return {"ok": True}

    @app.post("/api/anon")
    def anonymous():
        return {"ok": True}

    @app.post("/api/refused")
    def refused():
        audit.note_actor(user)
        raise HTTPException(status_code=403, detail="no")

    @app.post("/api/broken")
    def broken():
        audit.note_actor(user)
        raise HTTPException(status_code=500, detail="oops")

    @app.post("/api/own-row")
    def own_row():
        audit.note_actor(user)
        audit.record_separately("tool.deleted", user=user)
        return {"ok": True}

    @app.post("/api/v1/public")
    def public():
        audit.note_actor(user)
        return {"ok": True}

    @app.post("/api/auth/refresh")
    def refresh():
        audit.note_actor(user)
        return {"ok": True}

    app.state.user = user
    return SimpleNamespace(client=TestClient(app), db=audit_on, user=user)


def test_a_change_by_a_signed_in_person_leaves_one_row_with_the_route_template_not_the_real_path(mini):
    r = mini.client.post("/api/things/secret-id-123", headers={"user-agent": "UA/1", "x-forwarded-for": "203.0.113.9, 10.0.0.1"})
    assert r.status_code == 200
    (row,) = rows(mini.db)
    assert row.action == "api.post" and row.category == "api" and row.outcome == "success"
    assert row.route == "POST /api/things/{thing_id}" and "secret-id-123" not in json.dumps(row.details) + (row.route or "")
    assert row.details == {"status": 200}
    assert (row.actor_user_id, row.actor_email, row.actor_role, row.tenant_id) == (mini.user.id, "ann@example.com", "admin", DEFAULT_TENANT_ID)
    assert row.source_ip == "203.0.0.0/16" and row.user_agent == "UA/1"
    assert str(row.request_id) == r.headers["x-request-id"]


def test_a_read_leaves_no_row_and_still_gets_a_request_id(mini):
    r = mini.client.get("/api/things/1")
    assert rows(mini.db) == [] and uuid.UUID(r.headers["x-request-id"])


def test_a_request_nobody_signed_in_for_leaves_no_row(mini):
    mini.client.post("/api/anon")
    assert rows(mini.db) == []


def test_a_403_is_a_refusal_and_a_500_is_a_failure(mini):
    mini.client.post("/api/refused")
    mini.client.post("/api/broken")
    by_route = {r.route: r for r in rows(mini.db)}
    refused, broken = by_route["POST /api/refused"], by_route["POST /api/broken"]
    assert (refused.outcome, refused.reason, refused.details) == ("refused", "http_403", {"status": 403})
    assert (broken.outcome, broken.reason) == ("failure", "http_500")


def test_a_router_that_wrote_its_own_row_is_not_logged_twice(mini):
    mini.client.post("/api/own-row")
    (row,) = rows(mini.db)
    assert row.action == "tool.deleted"


def test_the_public_api_and_token_refresh_are_not_logged_here(mini):
    mini.client.post("/api/v1/public")
    mini.client.post("/api/auth/refresh")
    assert rows(mini.db) == []


def test_a_garbage_forwarded_address_is_dropped_not_stored_and_does_not_fail_the_request(mini):
    r = mini.client.post("/api/things/1", headers={"x-forwarded-for": "not-an-ip"})
    assert r.status_code == 200
    (row,) = rows(mini.db)
    assert row.source_ip is None


def test_a_broken_audit_table_does_not_change_the_answer(mini, monkeypatch):
    def broken():
        raise RuntimeError("no database")

    monkeypatch.setattr(audit, "_open_session", broken)
    assert mini.client.post("/api/things/1").status_code == 200


# ---------- sign-in routes ----------

@pytest.fixture()
def client(db, audit_on):
    app = FastAPI()
    app.add_middleware(audit.AuditMiddleware)
    app.include_router(auth_router.router)
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def all_text(db):
    return json.dumps([{c.name: str(getattr(r, c.name)) for c in AppAuditLog.__table__.columns} for r in rows(db)])


def test_a_sign_in_is_recorded_with_the_person_and_the_company(client, db):
    assert _register(client).status_code == 200
    (row,) = rows(db, action="auth.login")
    assert (row.outcome, row.actor_email, row.tenant_id, row.entity_type) == ("success", "ann@example.com", DEFAULT_TENANT_ID, "user")
    assert not rows(db, action="api.post")  # the router wrote its own row, so the middleware added none


def test_a_wrong_password_is_recorded_under_the_attacked_company_without_the_password(client, db):
    _register(client)
    r = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "Ann@Example.com", "password": "WRONG-password-1"})
    assert r.status_code == 401
    (row,) = rows(db, action="auth.login_failed")
    assert (row.outcome, row.reason, row.tenant_id, row.actor_user_id) == ("failure", "invalid_credentials", DEFAULT_TENANT_ID, None)
    assert row.details == {"email": "ann@example.com", "company": "intime-it-services"}
    assert "WRONG-password-1" not in all_text(db) and PASSWORD not in all_text(db)


def test_a_failed_sign_in_for_an_unknown_person_has_no_company(client, db):
    r = client.post("/api/auth/login", json={"tenant": "no-such-company", "email": "ghost@example.com", "password": "whatever-1"})
    assert r.status_code == 401
    (row,) = rows(db, action="auth.login_failed")
    assert row.tenant_id is None and row.details["email"] == "ghost@example.com"


def test_a_sign_out_is_recorded_for_the_person_who_signed_out(client, db):
    tokens = _register(client).json()
    assert client.post("/api/auth/logout", json={"refreshToken": tokens["refreshToken"]}).status_code == 204
    (row,) = rows(db, action="auth.logout")
    assert row.actor_email == "ann@example.com" and row.tenant_id == DEFAULT_TENANT_ID


def test_signing_out_with_a_dead_token_records_nothing_and_still_works(client, db):
    assert client.post("/api/auth/logout", json={"refreshToken": "not-a-token"}).status_code == 204
    assert rows(db, action="auth.logout") == []


def test_a_password_change_is_recorded_without_either_password(client, db):
    tokens = _register(client).json()
    r = client.post(
        "/api/auth/change-password",
        json={"currentPassword": PASSWORD, "newPassword": "A-brand-new-Passw0rd!"},
        headers={"Authorization": f"Bearer {tokens['accessToken']}"},
    )
    assert r.status_code == 200, r.text
    (row,) = rows(db, action="auth.password_changed")
    assert row.actor_email == "ann@example.com" and row.details == {"otherSessionsSignedOut": True}
    assert PASSWORD not in all_text(db) and "A-brand-new-Passw0rd!" not in all_text(db)


def test_a_refused_password_change_leaves_only_the_generic_refusal_row(client, db):
    tokens = _register(client).json()
    r = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "wrong-current-1", "newPassword": "A-brand-new-Passw0rd!"},
        headers={"Authorization": f"Bearer {tokens['accessToken']}"},
    )
    assert r.status_code == 400
    assert rows(db, action="auth.password_changed") == []
    (row,) = rows(db, action="api.post")
    assert (row.outcome, row.reason, row.route) == ("failure", "http_400", "POST /api/auth/change-password")


# ---------- the migration and the model agree ----------

def _migration():
    path = BACKEND / "alembic" / "versions" / "d4e0a6c3f257_app_audit_log.py"
    spec = importlib.util.spec_from_file_location("app_audit_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_migration_creates_exactly_the_columns_of_the_model():
    sql = _migration().TABLE
    body = sql[sql.index("(", sql.index("app_audit_log")) + 1 : sql.rindex(")")]
    columns = {m.group(1) for m in re.finditer(r"^\s{4}([a-z_]+)\s+(?:uuid|bigint|timestamptz|varchar|jsonb|inet)", body, re.M)}
    assert columns == {c.name for c in AppAuditLog.__table__.columns}


def test_the_migration_follows_the_previous_head_and_has_a_working_downgrade_order():
    module = _migration()
    assert module.revision == "d4e0a6c3f257" and module.down_revision == "c3d9f5b2e146"
    source = (BACKEND / "alembic" / "versions" / "d4e0a6c3f257_app_audit_log.py").read_text(encoding="utf8")
    downgrade = source[source.index("def downgrade"):]
    assert downgrade.index("DROP FUNCTION IF EXISTS app_audit_hash") < downgrade.index("DROP TABLE IF EXISTS app_audit_log")  # the function takes the table's row type
    assert downgrade.index("DROP TRIGGER IF EXISTS app_audit_log_chain") < downgrade.index("DROP TABLE")


def test_the_migration_sql_is_valid_postgresql():
    pglast = pytest.importorskip("pglast")
    module = _migration()
    for name in ("TABLE", "HASH_FUNCTION", "INSERT_TRIGGER_FUNCTION", "NO_CHANGE_FUNCTION", "VERIFY_FUNCTION"):
        pglast.parse_sql(getattr(module, name))
    for statement in module.INDEXES:
        pglast.parse_sql(statement)


def test_the_database_decides_seq_time_and_hashes_not_the_application():
    sql = _migration()
    trigger = sql.INSERT_TRIGGER_FUNCTION
    for assignment in ("NEW.seq :=", "NEW.occurred_at := clock_timestamp()", "NEW.prev_hash :=", "NEW.row_hash :="):
        assert assignment in trigger
    assert "pg_advisory_xact_lock" in trigger  # one writer at a time per company chain
    assert "append-only" in sql.NO_CHANGE_FUNCTION
