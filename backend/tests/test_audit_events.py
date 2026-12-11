"""Phase 2 of the application audit log: the sensitive actions write their own row, in the same transaction as the change, with
before and after (app/services/audit.py, table app_audit_log).

Users and Access, tools, knowledge bases, phone numbers, API keys. For each: the row exists, names the Admin who did it and the
company, carries the entity, and never carries a secret (a tool's headers, a user's password, an API key). A refused or failed
request leaves no "success" row for the change. Runs the real routes on in-memory SQLite (the fixtures of test_retention.py)."""

import uuid

import pytest
import sqlalchemy as sa
from sqlalchemy import MetaData, select

from app.models.api_key import ApiKey
from app.models.app_audit_log import AppAuditLog
from app.models.knowledge import KnowledgeBase
from app.models.phone_number import PhoneNumber
from app.models.tool import Tool
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.models.user import User
from app.services import audit

# The fixtures and helpers of the retention tests (a real app on SQLite, one company, one Admin, tools and knowledge base tables).
from test_agent_tab_caps import _secret, env  # noqa: F401  (fixtures are used by name)
from test_retention import PW, _kb, _put, _tables, _tool, vectors  # noqa: F401

SECRET_HEADER = "Bearer super-secret-tool-token"


@pytest.fixture(autouse=True)
def audit_on(env, monkeypatch):
    md = MetaData()
    sa.Table("agents", md, sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True))  # only so the number's foreign key resolves
    for parent in (Tenant.__table__, User.__table__):  # only so the foreign keys resolve; these tables already exist
        parent.to_metadata(md)
    copies = [t.to_metadata(md) for t in (AppAuditLog.__table__, PhoneNumber.__table__, ApiKey.__table__)]
    for copy in copies:
        for col in copy.columns:
            if col.server_default is not None and "gen_random_uuid" in str(col.server_default.arg):
                col.server_default = None
            elif col.server_default is not None and str(col.server_default.arg) in ("true", "now()"):
                col.server_default = sa.DefaultClause(sa.text("1") if str(col.server_default.arg) == "true" else sa.text("CURRENT_TIMESTAMP"))
    md.create_all(env.maker.kw["bind"], tables=copies)
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", env.maker)

    @sa.event.listens_for(env.maker, "before_flush")
    def _ids(session, _ctx, _instances):  # these ids have only a PostgreSQL default (gen_random_uuid()); SQLite has none
        for obj in session.new:
            if isinstance(obj, (Tool, KnowledgeBase, ApiKey, PhoneNumber)) and obj.id is None:
                obj.id = uuid.uuid4()


def rows(env, **where):
    with env.maker() as s:
        stmt = select(AppAuditLog)
        for key, value in where.items():
            stmt = stmt.where(getattr(AppAuditLog, key) == value)
        return s.scalars(stmt).all()


def one(env, action):
    found = rows(env, action=action)
    assert len(found) == 1, [r.action for r in rows(env)]
    return found[0]


def everything(env):
    return repr([(r.action, r.details, r.reason, r.entity_id) for r in rows(env)])


def admin_row(env, **checks):
    row = one(env, checks.pop("action"))
    assert (row.actor_email, row.actor_role, row.tenant_id, row.outcome) == ("admin@x.com", "admin", DEFAULT_TENANT_ID, "success")
    return row


def make_user(env, email="cara@x.com", access=None):
    body = {"name": "Cara", "email": email, "password": PW, "access": access if access is not None else {"contacts.main": "view"}}
    r = env.client.post("/api/users", json=body, headers=env.admin)
    assert r.status_code == 201, r.text
    return r.json()["id"]


# ---------- Users and Access ----------

def test_adding_a_user_is_recorded_with_the_access_given_and_not_the_password(env):
    user_id = make_user(env)
    row = admin_row(env, action="user.created")
    assert row.entity_type == "user" and row.entity_id == user_id
    assert row.details["email"] == "cara@x.com" and row.details["role"] == "user" and row.details["access"] == {"contacts.main": "view"}
    assert PW not in everything(env) and "password" not in str(row.details).lower().replace("[hidden]", "")


def test_a_refused_new_user_leaves_no_created_row(env):
    r = env.client.post("/api/users", json={"name": "Dan", "email": "dan@x.com", "password": PW, "access": {"developers.mcp": "edit"}}, headers=env.admin)
    assert r.status_code == 422
    assert rows(env, action="user.created") == []


def test_changing_access_records_before_and_after(env):
    user_id = make_user(env, access={"contacts.main": "view"})
    r = env.client.put(f"/api/users/{user_id}/pages", json={"access": {"contacts.main": "edit", "dashboard.main": "view"}}, headers=env.admin)
    assert r.status_code == 200, r.text
    row = admin_row(env, action="user.access_changed")
    assert row.entity_id == user_id
    assert row.details["before"] == {"contacts.main": "view"}
    assert row.details["after"] == {"contacts.main": "edit", "dashboard.main": "view"}


def test_deactivating_and_reactivating_and_renaming_are_separate_rows(env):
    user_id = make_user(env)
    assert env.client.patch(f"/api/users/{user_id}", json={"isActive": False}, headers=env.admin).status_code == 200
    assert env.client.patch(f"/api/users/{user_id}", json={"isActive": True, "name": "Cara Two"}, headers=env.admin).status_code == 200
    assert one(env, "user.deactivated").entity_id == user_id and one(env, "user.activated").entity_id == user_id
    renamed = one(env, "user.renamed")
    assert renamed.details == {"from": "Cara", "to": "Cara Two"}


def test_saving_the_same_values_again_records_no_status_or_name_change(env):
    user_id = make_user(env)
    assert env.client.patch(f"/api/users/{user_id}", json={"isActive": True, "name": "Cara"}, headers=env.admin).status_code == 200
    assert rows(env, action="user.deactivated") == [] and rows(env, action="user.activated") == [] and rows(env, action="user.renamed") == []


def test_an_admin_resetting_a_users_password_is_recorded_without_the_password(env):
    user_id = make_user(env)
    assert env.client.post(f"/api/users/{user_id}/password", json={"password": "Another-Passw0rd!9"}, headers=env.admin).status_code == 204
    row = admin_row(env, action="user.password_reset_by_admin")
    assert row.entity_id == user_id and row.details == {"email": "cara@x.com", "signedOutEverywhere": True}
    assert "Another-Passw0rd!9" not in everything(env)


# ---------- tools ----------

def test_a_tool_is_recorded_through_create_update_delete_restore_and_remove_without_its_headers(env):
    created = env.client.post(
        "/api/tools",
        json={"name": "invoice", "description": "d", "url": "https://example.com/hook", "headers": [{"key": "Authorization", "value": SECRET_HEADER}], "parameters": []},
        headers=env.admin,
    )
    assert created.status_code == 201, created.text
    tool_id = created.json()["id"]
    assert env.client.patch(f"/api/tools/{tool_id}", json={"description": "new", "headers": [{"key": "Authorization", "value": SECRET_HEADER}]}, headers=env.admin).status_code == 200
    assert env.client.delete(f"/api/tools/{tool_id}", headers=env.admin).status_code == 204
    assert env.client.post(f"/api/tools/{tool_id}/restore", headers=env.admin).status_code == 200
    assert env.client.delete(f"/api/tools/{tool_id}", headers=env.admin).status_code == 204
    assert env.client.post(f"/api/tools/{tool_id}/remove", headers=env.admin).status_code == 204

    assert admin_row(env, action="tool.created").details == {"name": "invoice"}
    assert admin_row(env, action="tool.updated").details == {"name": "invoice", "fields": ["description", "headers"]}
    assert len(rows(env, action="tool.deleted")) == 2 and admin_row(env, action="tool.restored").entity_id == tool_id
    assert SECRET_HEADER not in everything(env)


def test_removing_a_tool_says_whether_it_was_kept_for_the_super_admin_or_destroyed(env):
    first = _tool(env, "kept", deleted=True)
    second = _tool(env, "gone", deleted=True)
    assert _put(env, True, False).status_code == 200  # tools retention on
    assert env.client.post(f"/api/tools/{first}/remove", headers=env.admin).status_code == 204
    assert _put(env, False, False, confirm=True).status_code == 200  # off again: the kept tool is destroyed
    assert env.client.post(f"/api/tools/{second}/remove", headers=env.admin).status_code == 204  # box off: this one is destroyed at once
    removed = {r.entity_id: r.details for r in rows(env, action="tool.removed")}
    assert removed[str(first)] == {"name": "kept", "keptForSuperAdmin": True, "destroyed": False}
    assert removed[str(second)] == {"name": "gone", "keptForSuperAdmin": False, "destroyed": True}
    assert [r.entity_id for r in rows(env, action="retention.item_deleted")] == [str(first)]


# ---------- knowledge bases ----------

def test_a_knowledge_base_is_recorded_through_create_delete_restore_and_purge(env, vectors):
    created = env.client.post("/api/kb/collections", json={"name": "contracts", "client": "acme"}, headers=env.admin)
    assert created.status_code == 201, created.text
    kb_id = created.json()["id"]
    assert env.client.delete(f"/api/kb/collections/{kb_id}", headers=env.admin).status_code == 204
    assert env.client.post(f"/api/kb/collections/{kb_id}/restore", headers=env.admin).status_code == 200
    assert env.client.delete(f"/api/kb/collections/{kb_id}", headers=env.admin).status_code == 204
    assert env.client.delete(f"/api/kb/collections/{kb_id}/purge", headers=env.admin).status_code == 204
    assert admin_row(env, action="knowledge.created").details == {"name": "contracts"}
    assert len(rows(env, action="knowledge.deleted")) == 2 and admin_row(env, action="knowledge.restored").entity_id == kb_id
    purged = admin_row(env, action="knowledge.purged")
    assert purged.details == {"name": "contracts", "keptForSuperAdmin": False, "destroyed": True}  # the box was never turned on, so it is destroyed


def test_a_failed_vector_delete_on_purge_leaves_no_purged_row(env, vectors):
    kb_id = _kb(env, "contracts", deleted=True)
    vectors.fail = True
    assert env.client.delete(f"/api/kb/collections/{kb_id}/purge", headers=env.admin).status_code == 502
    assert rows(env, action="knowledge.purged") == []


def test_deleting_a_document_is_recorded_with_its_file_name(env, vectors):
    kb_id = _kb(env, "contracts", docs=1)
    with env.maker() as s:
        from app.models.knowledge import KnowledgeDocument

        doc_id = s.scalar(select(KnowledgeDocument.id).where(KnowledgeDocument.collection_id == kb_id))
    assert env.client.delete(f"/api/kb/documents/{doc_id}", headers=env.admin).status_code == 204
    row = admin_row(env, action="knowledge.document_deleted")
    assert row.entity_id == str(doc_id) and row.details["fileName"] == "f0.txt"


# ---------- phone numbers ----------

def test_adding_and_editing_a_phone_number_are_recorded(env):
    created = env.client.post("/api/phone-numbers", json={"number": "+14155550100", "label": "Sales"}, headers=env.admin)
    assert created.status_code == 201, created.text
    phone_id = created.json()["id"]
    assert env.client.patch(f"/api/phone-numbers/{phone_id}", json={"label": "Support"}, headers=env.admin).status_code == 200
    assert admin_row(env, action="phone_number.added").details == {"number": "+14155550100", "label": "Sales"}
    assert admin_row(env, action="phone_number.updated").details == {"number": "+14155550100", "fields": ["label"]}


def test_a_duplicate_phone_number_leaves_no_added_row(env):
    assert env.client.post("/api/phone-numbers", json={"number": "+14155550100", "label": "a"}, headers=env.admin).status_code == 201
    assert env.client.post("/api/phone-numbers", json={"number": "+14155550100", "label": "b"}, headers=env.admin).status_code == 409
    assert len(rows(env, action="phone_number.added")) == 1


# ---------- API keys ----------

def test_creating_and_revoking_an_api_key_never_logs_the_key(env):
    created = env.client.post("/api/developer/api-keys", json={"name": "ci", "scopes": ["calls:read"]}, headers=env.admin)
    if created.status_code != 201:  # scope names are the platform's; use whatever it offers
        scopes = env.client.get("/api/developer/api-keys", headers=env.admin).json()["scopes"]
        created = env.client.post("/api/developer/api-keys", json={"name": "ci", "scopes": [next(s["value"] for s in scopes if s["available"])]}, headers=env.admin)
    assert created.status_code == 201, created.text
    full_key, key_id = created.json()["fullKey"], created.json()["key"]["id"]
    assert env.client.post(f"/api/developer/api-keys/{key_id}/revoke", headers=env.admin).status_code == 200
    made = admin_row(env, action="apikey.created")
    assert made.entity_id == key_id and made.details["name"] == "ci" and made.details["keyPrefix"] and made.details["scopes"]
    assert admin_row(env, action="apikey.revoked").entity_id == key_id
    assert full_key not in everything(env)
