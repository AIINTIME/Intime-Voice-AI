"""The View or Edit control on every button of the Agent Studio, enforced by the server.

The Super Admin application sets, per company: the page (on or off, View or Edit), each sub-page, and each tab or button. This
application only reads those and obeys. The level that applies is the lowest on the chain page > sub-page > tab or button. These
tests cover the 18 buttons (the 8 tabs are in tests/test_agent_tab_caps.py), and the rules around them:

  * each button is refused at View with a stable code, and passes at Edit
  * a sub-page at View blocks its own buttons and no other sub-page; a page at View blocks all of them
  * a page that is off answers access_module_off for the Admin and for a User
  * a User never goes above the company, and a User at View cannot change anything
  * reads (lists, search, run history) stay open at View
  * a retired item and a cap on a key this code does not know change nothing
  * the sa_ tables missing: everything runs at Edit, with a warning, and nothing crashes
  * one company never sees another company's caps
  * a refused change is written to the audit log with no personal data
  * a sweep fails when a key in the catalogue or in the migrations has no guard in code, or a write route has no guard

Only this repository: the migrations read here are this repository's own copies."""

import importlib.util
import inspect
import logging
import pathlib
import re
import uuid
from types import SimpleNamespace

import pytest
from fastapi.routing import APIRoute
from sqlalchemy import DefaultClause, MetaData, create_engine, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.models import catalogue as cat
from app.models.access import AccessItem, Page, SubPage, TenantAccessCap, TenantPageAccess
from app.models.app_audit_log import AppAuditLog
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.routers import agents as agents_router
from app.services import access as access_service
from app.services.tenancy import Context

# The fixture and helpers of the tab tests: a real app on in-memory SQLite, one company, one Admin, and a way to cap keys.
from test_agent_tab_caps import _secret, _status, env  # noqa: F401  (fixtures are used by name)

BACKEND = pathlib.Path(__file__).resolve().parents[1]
STUDIO_PREFIXES = ("/api/agents", "/api/tools", "/api/kb", "/api/regression")

A = cat  # short name for the constants

# key -> (method, path, request arguments). Each route is the one the screen's button calls. Edit name and category is a field rule on
# PATCH /api/agents/{id} (a save that changes name, client or industry), tested on the helper that route calls.
BUTTON_ROUTES = {
    A.ACTION_NEW_AGENT: ("POST", "/api/agents", {"json": {"name": "A"}}),
    A.ACTION_DELETE_AGENT: ("DELETE", "/api/agents/{id}", {}),
    A.ACTION_NEW_TOOL: ("POST", "/api/tools", {"json": {}}),
    A.ACTION_EDIT_TOOL: ("PATCH", "/api/tools/{id}", {"json": {}}),
    A.ACTION_DELETE_TOOL: ("DELETE", "/api/tools/{id}", {}),
    A.ACTION_TEST_TOOL: ("POST", "/api/tools/{id}/test", {"json": {"arguments": {}}}),
    A.ACTION_NEW_COLLECTION: ("POST", "/api/kb/collections", {"json": {"name": "c"}}),
    A.ACTION_DELETE_COLLECTION: ("DELETE", "/api/kb/collections/{id}", {}),
    A.ACTION_UPLOAD_DOCUMENTS: ("POST", "/api/kb/collections/{id}/documents", {"files": {"file": ("a.txt", b"hello", "text/plain")}}),
    A.ACTION_DELETE_DOCUMENTS: ("DELETE", "/api/kb/documents/{id}", {}),
    A.ACTION_NEW_SCENARIO: ("POST", "/api/regression/scenarios", {"json": {}}),
    A.ACTION_BUILD_SCENARIO: ("POST", "/api/regression/scenarios/{id}/build", {}),
    A.ACTION_DELETE_SCENARIO: ("DELETE", "/api/regression/scenarios/{id}", {}),
    A.ACTION_RUN_SUITE: ("POST", "/api/regression/agents/{id}/run", {}),
}
SUB_PAGE_OF = {key: next(i.parent for i in cat.CAP_ITEMS if i.key == key) for key in BUTTON_ROUTES}
ITEM_NAME = {i.key: i.name for i in cat.CAP_ITEMS}
TOOLS_SUB = "agent_studio.tools"
KB_SUB = "agent_studio.knowledge_base"
ALL_BUTTONS = list(BUTTON_ROUTES)


def _call(env, headers, key):
    method, path, kw = BUTTON_ROUTES[key]
    return _status(env, headers, method, path, **kw)


def _audit_rows(env):
    """The refusal rows, oldest first, from the application audit log (app/services/audit.py; since 2026-12-10 the one audit table)."""
    with env.maker() as s:
        return s.execute(select(AppAuditLog).order_by(AppAuditLog.occurred_at, AppAuditLog.id)).scalars().all()


@pytest.fixture(autouse=True)
def _audit_log_on(_secret, env, monkeypatch):  # _secret first: the login secret must be set before env signs its tokens
    """The audit log is off in unit tests (tests/conftest.py); these tests are about it, so it is on, with its table on the env database."""
    from sqlalchemy import MetaData

    from app.services import audit

    md = MetaData()
    copy = AppAuditLog.__table__.to_metadata(md)
    for col in copy.columns:
        col.server_default = None
    md.create_all(env.maker.kw["bind"], tables=[copy])
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", env.maker)


# ---------------------------------------------------------------- each button
def test_the_buttons_covered_here_are_the_15_new_keys_plus_edit_details():
    new_keys = set(cat.CAP_ITEM_KEYS) - set(cat.TAB_KEYS) - {cat.ACTION_TEST, cat.ACTION_PUBLISH, cat.ACTION_REVERT}
    assert new_keys == set(BUTTON_ROUTES) | {cat.ACTION_EDIT_DETAILS}
    assert len(new_keys) == 15


@pytest.mark.parametrize("key", ALL_BUTTONS)
def test_a_view_button_is_refused_with_a_stable_code_and_passes_at_edit(env, key):
    before = _call(env, env.admin, key)
    assert before.status_code != 403, "the route must pass its gate when nothing is capped"
    env.cap(key)
    refused = _call(env, env.admin, key)
    assert refused.status_code == 403
    body = refused.json()
    assert body["code"] == "access_view_only"
    assert ITEM_NAME[key] in body["detail"] and "View only" in body["detail"]
    assert set(body) == {"detail", "code"}  # nothing internal comes back


@pytest.mark.parametrize("key", ALL_BUTTONS)
def test_a_view_button_does_not_block_a_button_on_another_sub_page(env, key):
    env.cap(key)
    for other, (method, path, kw) in BUTTON_ROUTES.items():
        if SUB_PAGE_OF[other] == SUB_PAGE_OF[key]:
            continue
        assert _status(env, env.admin, method, path, **kw).status_code != 403, other


def test_one_view_button_does_not_block_the_other_buttons_of_its_own_sub_page(env):
    env.cap(cat.ACTION_DELETE_TOOL)
    assert _call(env, env.admin, cat.ACTION_DELETE_TOOL).status_code == 403
    for other in (cat.ACTION_NEW_TOOL, cat.ACTION_EDIT_TOOL, cat.ACTION_TEST_TOOL):
        assert _call(env, env.admin, other).status_code != 403, other


# ---------------------------------------------------------------- edit name and category (a field rule on the agent save)
def _ctx(caps=()):
    return Context(user=SimpleNamespace(role="admin"), tenant=SimpleNamespace(id=uuid.uuid4()), pages=frozenset(), levels={"agent_studio.agents": "edit"}, caps=frozenset(caps))


def _agent(**fields):
    base = {"name": "A", "client": "Acme", "industry": "Banking", "system_prompt": "Hello"}
    base.update(fields)
    return SimpleNamespace(**base)


@pytest.mark.parametrize("field, value", [("name", "Renamed"), ("client", "Other client"), ("industry", "Healthcare")])
def test_changing_name_client_or_category_is_refused_when_edit_details_is_view(field, value):
    with pytest.raises(Exception) as refused:
        agents_router._refuse_capped_tab_changes(_ctx([cat.ACTION_EDIT_DETAILS]), _agent(), {field: value})
    assert refused.value.status_code == 403 and refused.value.code == "access_view_only"
    assert refused.value.detail == "Edit name and category is set to View only for your organization."


def test_a_save_that_keeps_name_client_and_category_is_not_refused():
    """The builder sends the whole agent with every save. The same values are not a change."""
    ctx = _ctx([cat.ACTION_EDIT_DETAILS])
    agents_router._refuse_capped_tab_changes(ctx, _agent(), {"name": "A", "client": "Acme", "industry": "Banking", "system_prompt": "Changed"})


def test_an_empty_category_and_no_category_are_the_same_value():
    ctx = _ctx([cat.ACTION_EDIT_DETAILS])
    agents_router._refuse_capped_tab_changes(ctx, _agent(industry=None, client=None), {"industry": "", "client": ""})
    agents_router._refuse_capped_tab_changes(ctx, _agent(industry="", client=""), {"industry": None, "client": None})
    with pytest.raises(Exception):
        agents_router._refuse_capped_tab_changes(ctx, _agent(industry=None), {"industry": "Banking"})


def test_edit_details_view_does_not_lock_the_other_settings_and_a_locked_tab_does_not_lock_the_name():
    agents_router._refuse_capped_tab_changes(_ctx([cat.ACTION_EDIT_DETAILS]), _agent(), {"system_prompt": "New prompt"})
    agents_router._refuse_capped_tab_changes(_ctx([cat.TAB_VOICE]), _agent(), {"name": "Renamed"})


def test_a_name_change_and_a_locked_tab_change_are_both_named():
    with pytest.raises(Exception) as refused:
        agents_router._refuse_capped_tab_changes(
            _ctx([cat.ACTION_EDIT_DETAILS, cat.TAB_BASIC]), _agent(), {"name": "Renamed", "system_prompt": "New prompt"}
        )
    assert "Basic Settings" in refused.value.detail and "Edit name and category" in refused.value.detail


def test_with_no_cap_a_rename_is_never_refused():
    agents_router._refuse_capped_tab_changes(_ctx(), _agent(), {"name": "Renamed", "client": "Other", "industry": "Healthcare"})


# ---------------------------------------------------------------- the chain: page > sub-page > button
def test_a_sub_page_at_view_blocks_its_own_buttons_and_no_other_sub_page(env):
    env.cap(TOOLS_SUB)
    for key in (cat.ACTION_NEW_TOOL, cat.ACTION_EDIT_TOOL, cat.ACTION_DELETE_TOOL, cat.ACTION_TEST_TOOL):
        refused = _call(env, env.admin, key)
        assert refused.status_code == 403 and refused.json()["code"] == "access_view_only", key
    for key in (cat.ACTION_NEW_COLLECTION, cat.ACTION_NEW_SCENARIO, cat.ACTION_DELETE_AGENT):
        assert _call(env, env.admin, key).status_code != 403, key


def test_a_button_is_never_higher_than_its_sub_page_even_with_no_row_of_its_own(env):
    env.cap(KB_SUB)  # the buttons of Knowledge Base have no cap row, the sub-page is at View
    for key in (cat.ACTION_NEW_COLLECTION, cat.ACTION_DELETE_COLLECTION, cat.ACTION_UPLOAD_DOCUMENTS, cat.ACTION_DELETE_DOCUMENTS):
        assert _call(env, env.admin, key).status_code == 403, key


def test_a_page_at_view_blocks_every_button_for_the_admin(env):
    env.set_page_level("agent_studio", "view")
    for key in ALL_BUTTONS:
        refused = _call(env, env.admin, key)
        assert refused.status_code == 403 and refused.json()["code"] == "access_view_only", key


def test_a_page_at_view_with_a_button_cap_is_still_view(env):
    env.set_page_level("agent_studio", "view")
    env.cap(cat.ACTION_NEW_TOOL)
    assert _call(env, env.admin, cat.ACTION_NEW_TOOL).json()["code"] == "access_view_only"


def test_a_page_at_edit_and_a_button_at_edit_works(env):
    for key in ALL_BUTTONS:
        assert _call(env, env.admin, key).status_code != 403, key


# ---------------------------------------------------------------- the page is off
def _switch_off(env, page="agent_studio"):
    with env.maker() as s:
        s.execute(TenantPageAccess.__table__.delete().where(TenantPageAccess.page_id == cat.page_id(page)))
        s.commit()


def test_a_page_that_is_off_answers_module_off_for_the_admin_on_every_button_and_on_reads(env):
    _switch_off(env)
    for key in ALL_BUTTONS:
        refused = _call(env, env.admin, key)
        assert refused.status_code == 403 and refused.json()["code"] == "access_module_off", key
    # (The agent list and one agent stay readable with any other page: the Telephony, Dashboard and Campaigns screens fill their dropdowns from them.)
    for path in ("/api/tools", "/api/kb/collections", "/api/agents/{id}/versions", "/api/regression/scenarios"):
        refused = _status(env, env.admin, "GET", path)
        assert refused.status_code == 403 and refused.json()["code"] == "access_module_off", path


def test_a_page_that_is_off_answers_module_off_for_a_user_who_holds_the_grants(env):
    user = env.person("ann", {TOOLS_SUB: "edit", KB_SUB: "edit", "agent_studio.agents": "edit", "agent_studio.regression_tests": "edit"})
    assert _call(env, user, cat.ACTION_NEW_TOOL).status_code != 403
    _switch_off(env)
    for key in ALL_BUTTONS:
        refused = _call(env, user, key)
        assert refused.status_code == 403 and refused.json()["code"] == "access_module_off", key
    assert _status(env, user, "GET", "/api/tools").json()["code"] == "access_module_off"


def test_switching_a_different_page_off_does_not_touch_agent_studio(env):
    _switch_off(env, "contacts")
    assert _call(env, env.admin, cat.ACTION_NEW_TOOL).status_code != 403


# ---------------------------------------------------------------- the user, on top of the company
def test_a_user_with_edit_is_still_refused_a_button_the_company_has_at_view(env):
    env.cap(cat.ACTION_NEW_TOOL)
    user = env.person("bob", {TOOLS_SUB: "edit"})
    refused = _call(env, user, cat.ACTION_NEW_TOOL)
    assert refused.status_code == 403 and refused.json()["code"] == "access_view_only"
    assert _call(env, user, cat.ACTION_EDIT_TOOL).status_code != 403  # the other buttons of the sub-page still work


def test_a_user_cannot_exceed_the_company_level_through_user_page_access(env):
    env.set_page_level("agent_studio", "view")
    user = env.person("cat", {TOOLS_SUB: "edit", KB_SUB: "edit"})
    for key in (cat.ACTION_NEW_TOOL, cat.ACTION_DELETE_COLLECTION):
        assert _call(env, user, key).status_code == 403, key
    me = env.client.get("/api/auth/me", headers=user).json()
    assert me["access"][TOOLS_SUB] == "view"


def test_a_user_at_view_can_read_but_not_change(env):
    user = env.person("dan", {TOOLS_SUB: "view"})
    refused = _call(env, user, cat.ACTION_NEW_TOOL)
    assert refused.status_code == 403 and refused.json()["code"] == "access_view_only"
    assert _status(env, user, "GET", "/api/tools").status_code != 403


def test_a_user_without_the_grant_is_refused_as_not_granted_with_the_old_text(env):
    user = env.person("eve", {KB_SUB: "edit"})  # the company has the tools page, the Admin did not give it to this person
    refused = _call(env, user, cat.ACTION_NEW_TOOL)
    assert refused.status_code == 403
    assert refused.json() == {"detail": "Access not granted.", "code": "access_not_granted"}


def test_a_user_granted_edit_on_one_sub_page_works_there_and_nowhere_else(env):
    user = env.person("fay", {TOOLS_SUB: "edit"})
    assert _call(env, user, cat.ACTION_NEW_TOOL).status_code != 403
    assert _call(env, user, cat.ACTION_NEW_COLLECTION).status_code == 403


# ---------------------------------------------------------------- reads stay open at View
def test_reads_stay_open_when_everything_is_at_view(env):
    env.cap("agent_studio.agents", TOOLS_SUB, KB_SUB, "agent_studio.regression_tests", *cat.CAP_ITEM_KEYS)
    reads = [
        ("GET", "/api/agents", {}), ("GET", "/api/agents/{id}", {}), ("GET", "/api/agents/{id}/versions", {}),
        ("GET", "/api/tools", {}), ("GET", "/api/tools/{id}", {}),
        ("GET", "/api/kb/collections", {}), ("GET", "/api/kb/collections/{id}", {}),
        ("POST", "/api/kb/collections/{id}/retrieve", {"json": {"query": "hello"}}),  # a search, not a change
        ("GET", "/api/regression/scenarios?agent_id=" + str(uuid.uuid4()), {}),
        ("GET", "/api/regression/agents/{id}/runs", {}), ("GET", "/api/regression/runs/{id}", {}),
    ]
    for method, path, kw in reads:
        response = _status(env, env.admin, method, path, **kw)
        assert response.status_code != 403, (method, path, response.text)


# ---------------------------------------------------------------- rows this code ignores
def test_a_retired_button_is_ignored(env):
    env.cap(cat.ACTION_NEW_TOOL)
    assert _call(env, env.admin, cat.ACTION_NEW_TOOL).status_code == 403
    with env.maker() as s:
        s.execute(AccessItem.__table__.update().where(AccessItem.key == cat.ACTION_NEW_TOOL).values(is_active=False))
        s.commit()
    assert _call(env, env.admin, cat.ACTION_NEW_TOOL).status_code != 403


def test_a_cap_on_a_key_this_code_does_not_know_changes_nothing(env):
    env.cap("agent_studio.tools.action.nope", "agent_studio.nowhere.action.nope")
    for key in ALL_BUTTONS:
        assert _call(env, env.admin, key).status_code != 403, key
    me = env.client.get("/api/auth/me", headers=env.admin).json()
    assert me["companyCaps"] == []


# ---------------------------------------------------------------- the browser gets the levels
def test_the_login_payload_lists_every_button_at_view_and_nothing_else(env):
    env.cap(cat.ACTION_NEW_TOOL, cat.ACTION_DELETE_AGENT, cat.TAB_VOICE)
    me = env.client.get("/api/auth/me", headers=env.admin).json()
    assert sorted(me["companyCaps"]) == sorted([cat.ACTION_NEW_TOOL, cat.ACTION_DELETE_AGENT, cat.TAB_VOICE])
    user = env.person("gus", {TOOLS_SUB: "edit"})
    assert cat.ACTION_NEW_TOOL in env.client.get("/api/auth/me", headers=user).json()["companyCaps"]


# ---------------------------------------------------------------- the sa_ tables are missing
def test_with_the_cap_tables_missing_everything_runs_at_edit_and_a_warning_is_logged(caplog):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, Page.__table__, SubPage.__table__, TenantPageAccess.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)  # no sa_access_items, no sa_tenant_access_caps
    with sessionmaker(bind=engine)() as s:
        with caplog.at_level(logging.WARNING, logger="access"):
            assert access_service.company_caps(s, DEFAULT_TENANT_ID) == frozenset()
            assert access_service.company_item_caps(s, DEFAULT_TENANT_ID) == frozenset()
            access_service.company_caps(s, DEFAULT_TENANT_ID)  # asked again: the warning is not repeated
        assert len([r for r in caplog.records if "ACCESS_CAPS_TABLES_MISSING" in r.getMessage()]) == 1


# ---------------------------------------------------------------- one company never sees another's caps
def test_one_company_never_sees_the_caps_of_another(env):
    other = uuid.uuid4()
    with env.maker() as s:
        s.add(Tenant(id=other, name="Other Co", slug="other-co", status="active"))
        s.flush()
        for key in (cat.ACTION_NEW_TOOL, cat.TAB_VOICE):
            s.add(TenantAccessCap(tenant_id=other, item_id=s.scalar(select(AccessItem.id).where(AccessItem.key == key)), level="view", granted_by="tests"))
        s.add(TenantAccessCap(tenant_id=other, sub_page_id=cat.sub_page_id(TOOLS_SUB), level="view", granted_by="tests"))
        s.commit()
        assert access_service.company_caps(s, other) == frozenset({cat.ACTION_NEW_TOOL, cat.TAB_VOICE, TOOLS_SUB})
        assert access_service.company_caps(s, DEFAULT_TENANT_ID) == frozenset()
        assert access_service.company_levels(s, DEFAULT_TENANT_ID)[TOOLS_SUB] == "edit"
    assert env.client.get("/api/auth/me", headers=env.admin).json()["companyCaps"] == []
    assert _call(env, env.admin, cat.ACTION_NEW_TOOL).status_code != 403


# ---------------------------------------------------------------- the audit entry of a refused change
def test_a_refused_change_is_written_to_the_audit_log_without_personal_data(env):
    env.cap(cat.ACTION_NEW_TOOL)
    assert _audit_rows(env) == []
    assert _call(env, env.admin, cat.ACTION_NEW_TOOL).status_code == 403
    rows = _audit_rows(env)
    assert len(rows) == 1
    row = rows[0]
    assert row.tenant_id == DEFAULT_TENANT_ID
    assert row.actor_type == "user" and row.actor_role == "admin"
    assert row.action == "access.denied" and row.outcome == "refused" and row.category == "access"
    assert row.entity_type == "access_item" and row.entity_id == cat.ACTION_NEW_TOOL  # the key that refused it
    assert row.reason == "access_view_only" and row.details == {"key": cat.ACTION_NEW_TOOL, "code": "access_view_only"}
    assert row.route == "POST /api/tools"  # the route template, never the real path with ids
    assert row.source_ip is None  # the test client has no real address; a real one is stored masked
    with env.maker() as s:
        from app.models.user import User

        admin = s.scalar(select(User).where(User.email == "admin@x.com"))
        assert row.actor_user_id == admin.id and row.actor_email == "admin@x.com"


def test_a_page_off_and_a_missing_grant_are_audited_too(env):
    user = env.person("hal", {KB_SUB: "edit"})
    assert _call(env, user, cat.ACTION_NEW_TOOL).status_code == 403
    _switch_off(env)
    assert _call(env, env.admin, cat.ACTION_DELETE_TOOL).status_code == 403
    rows = _audit_rows(env)
    assert [(r.reason, r.route) for r in rows] == [("access_not_granted", "POST /api/tools"), ("access_module_off", "DELETE /api/tools/{tool_id}")]
    assert [r.actor_role for r in rows] == ["user", "admin"]


def test_an_allowed_change_writes_no_denied_entry(env):
    _call(env, env.admin, cat.ACTION_NEW_TOOL)
    assert [r for r in _audit_rows(env) if r.action == "access.denied"] == []  # (the generic api.post row of any change is not a refusal)


def test_the_answer_does_not_change_when_the_audit_write_fails(env, monkeypatch):
    from app.services import audit

    def boom():
        raise RuntimeError("audit store down")

    monkeypatch.setattr(audit, "_open_session", boom)
    env.cap(cat.ACTION_NEW_TOOL)
    refused = _call(env, env.admin, cat.ACTION_NEW_TOOL)
    assert refused.status_code == 403 and refused.json()["code"] == "access_view_only"


@pytest.fixture(autouse=True)
def _fresh_read_throttle():
    from app.services import access_audit

    access_audit._last_read_row.clear()
    yield
    access_audit._last_read_row.clear()


def _read_refused(env, headers):
    """A person with no access to the Tools page asks for the list: a refused READ."""
    return _status(env, headers, "GET", "/api/tools")


def test_two_refused_changes_write_two_rows(env):
    env.cap(cat.ACTION_NEW_TOOL)
    for _ in range(2):
        assert _call(env, env.admin, cat.ACTION_NEW_TOOL).status_code == 403
    assert len(_audit_rows(env)) == 2


def test_a_refused_read_that_repeats_writes_one_row_in_the_window(env):
    user = env.person("hal", {KB_SUB: "edit"})
    for _ in range(5):
        assert _read_refused(env, user).status_code == 403
    rows = _audit_rows(env)
    assert len(rows) == 1
    assert rows[0].reason == "access_not_granted" and rows[0].route == "GET /api/tools"


def test_a_refused_read_writes_another_row_after_the_window(env, monkeypatch):
    from app.services import access_audit

    clock = [1000.0]
    monkeypatch.setattr(access_audit.time, "monotonic", lambda: clock[0])
    user = env.person("hal", {KB_SUB: "edit"})
    _read_refused(env, user)
    clock[0] += access_audit.READ_WINDOW_SECONDS - 1
    _read_refused(env, user)
    assert len(_audit_rows(env)) == 1
    clock[0] += 2
    _read_refused(env, user)
    assert len(_audit_rows(env)) == 2


def test_one_persons_refused_reads_do_not_hide_another_persons(env):
    first = env.person("hal", {KB_SUB: "edit"})
    second = env.person("ida", {KB_SUB: "edit"})
    _read_refused(env, first)
    _read_refused(env, second)
    assert len(_audit_rows(env)) == 2


def test_a_refused_change_is_never_throttled_by_a_refused_read(env):
    user = env.person("hal", {KB_SUB: "edit"})
    _read_refused(env, user)
    assert _call(env, user, cat.ACTION_NEW_TOOL).status_code == 403
    assert _call(env, user, cat.ACTION_NEW_TOOL).status_code == 403
    assert len(_audit_rows(env)) == 3


def test_the_read_throttle_table_stays_small(env, monkeypatch):
    from app.services import access_audit

    monkeypatch.setattr(access_audit, "_READ_TABLE_LIMIT", 3)
    for n in range(10):
        access_audit._read_row_due(f"p{n}", "k", "GET /x")
    assert len(access_audit._last_read_row) <= 3


def test_the_refusal_answer_is_the_same_whether_or_not_a_row_is_written(env):
    user = env.person("hal", {KB_SUB: "edit"})
    first = _read_refused(env, user)  # writes a row
    second = _read_refused(env, user)  # throttled, no row
    assert first.status_code == second.status_code == 403
    assert first.json() == second.json()
    assert len(_audit_rows(env)) == 1


# ---------------------------------------------------------------- every key has a guard in code
def _load_migration(prefix):
    path = next((BACKEND / "alembic" / "versions").glob(f"{prefix}_*.py"))
    spec = importlib.util.spec_from_file_location(prefix, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _studio_routes():
    return [r for r in app.routes if isinstance(r, APIRoute) and r.path.startswith(STUDIO_PREFIXES)]


def _dependency_item_keys(route):
    keys, stack = set(), list(route.dependant.dependencies)
    while stack:
        dep = stack.pop()
        keys.update(getattr(dep.call, "item_keys", ()))
        stack.extend(dep.dependencies)
    return keys


def _inline_item_keys(source):
    """Keys named in `require_item_edit(ctx, ACTION_X, ...)` calls, resolved against the catalogue."""
    keys = set()
    for names in re.findall(r"require_item_edit\(ctx,\s*([A-Za-z_, ]+)\)", source):
        for name in (n.strip() for n in names.split(",") if n.strip()):
            value = getattr(cat, name, None)
            if isinstance(value, str):
                keys.add(value)
    return keys


def _guarded_keys():
    """Every key a route or a field rule checks, found from the code itself."""
    keys = set()
    for route in _studio_routes():
        keys |= _dependency_item_keys(route)
    keys |= _inline_item_keys(inspect.getsource(agents_router))
    helper = inspect.getsource(agents_router._refuse_capped_tab_changes)
    assert "TAB_OF_FIELD" in helper and "ACTION_EDIT_DETAILS" in helper
    assert "_refuse_capped_tab_changes(ctx, agent, updates)" in inspect.getsource(agents_router.update_agent)
    keys |= set(cat.TAB_KEYS) | {cat.ACTION_EDIT_DETAILS}  # the save route checks the field map of each tab, and the name fields
    return keys


def test_every_key_in_the_catalogue_has_a_guard_in_code():
    guarded = _guarded_keys()
    assert set(cat.CAP_ITEM_KEYS) - guarded == set(), "a key with no guard: a View switch on the platform would change nothing here"
    assert guarded - set(cat.CAP_ITEM_KEYS) == set(), "a guard for a key the catalogue does not list"


def test_every_key_the_migrations_seed_has_a_guard_in_code():
    first, second = _load_migration("y9f5b1d3e607"), _load_migration("z0a6c2e4f718")
    seeded = {key for key, _name, _kind in first.ITEMS} | set(second.KEYS)
    assert len(seeded) == 26
    assert seeded - _guarded_keys() == set(), "the migration seeds a switch this application does not obey"


# A route that changes nothing, or whose guard is not a button key. Each entry says why.
UNGUARDED_WRITE_ROUTES = {
    ("POST", "/api/kb/collections/{collection_id}/retrieve"): "a search (Query or retrieve): reads stay open at View",
}


def test_every_write_route_of_the_agent_studio_has_a_guard_or_a_reason():
    unguarded = []
    for route in _studio_routes():
        for method in sorted(route.methods - {"GET", "HEAD", "OPTIONS"}):
            source = inspect.getsource(route.endpoint)
            guarded = (
                bool(_dependency_item_keys(route))
                or "require_item_edit(" in source
                or "_refuse_capped_tab_changes(" in source
            )
            if not guarded and (method, route.path) not in UNGUARDED_WRITE_ROUTES:
                unguarded.append((method, route.path))
    assert unguarded == [], f"write routes with no item guard and no reason: {unguarded}"
    for method, path in UNGUARDED_WRITE_ROUTES:  # a reason for a route that no longer exists is stale
        assert any(r.path == path and method in r.methods for r in _studio_routes()), (method, path)


def test_every_guarded_route_is_behind_its_page_gate_first():
    """The page gate (module off, sub-page at View) answers before the button check, so the code is the right one."""
    for route in _studio_routes():
        if _dependency_item_keys(route):
            names = [getattr(d.call, "__qualname__", "") for d in route.dependant.dependencies]
            gate = next(i for i, n in enumerate(names) if n.startswith("require_access") or n.startswith("require_page"))
            item = next(i for i, n in enumerate(names) if "require_item" in n)
            assert gate < item, (route.path, names)


# ---------------------------------------------------------------- the other ways in
def test_the_public_api_has_exactly_two_writes_and_both_are_accounted_for():
    writes = {(m, r.path) for r in app.routes if isinstance(r, APIRoute) and r.path.startswith("/api/v1") for m in r.methods - {"GET", "HEAD", "OPTIONS"}}
    assert writes == {("POST", "/api/v1/calls"), ("PATCH", "/api/v1/agents/{agent_id}/status")}
    source = inspect.getsource(importlib.import_module("app.routers.public_v1"))
    assert "ACTION_PUBLISH in access_service.company_item_caps(db, agent.tenant_id)" in source  # the status write is Publish and Unpublish
    # Placing a call is not an Agent Studio button: it has no key, and its own API key scope guards it.


def test_every_mcp_tool_only_reads():
    source = (BACKEND / "app" / "mcp_server" / "server.py").read_text(encoding="utf-8")
    names = re.findall(r"@mcp\.tool\(\)\s+async def (\w+)\(", source)
    assert names, "no MCP tool found: the check is stale"
    assert [n for n in names if not n.startswith(("list_", "get_", "search_"))] == [], "an MCP tool that may change data needs an item guard"


def test_the_app_has_no_websocket_route_that_changes_agent_studio_data():
    from fastapi.routing import APIWebSocketRoute

    assert [r.path for r in app.routes if isinstance(r, APIWebSocketRoute)] == []
