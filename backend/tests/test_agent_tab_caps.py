"""The platform (Super Admin application) can lower a sub-page, a tab or a button to View for a whole company.

  * the list of items is the agreed one (the Super Admin application keeps the same list; its test holds the same keys)
  * every agent setting belongs to exactly one place, so a new setting cannot slip past a locked tab
  * a sub-page cap lowers the sub-page level for the Admin and for Users, and the Admin cannot hand out more than it
  * a tab cap refuses a change to that tab by a direct call to the server, and nothing is written
  * a button cap refuses Publish, Unpublish, Revert and Test Agent
  * with no cap anything works as before

Runs on in-memory SQLite. The agents table cannot be built there (it has array columns), so the save rule is tested on the helper
the route calls, and the buttons through the real routes: their cap check runs before the route looks the agent up."""

import os
import re
import uuid
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, event, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import catalogue as cat  # noqa: E402
from app.models.api_key import ApiAuditLog  # noqa: E402
from app.models.access import AccessItem, Page, ResourceAssignment, SubPage, TenantAccessCap, TenantPageAccess, UserPageAccess  # noqa: E402
from app.models.agent_tabs import HEADER_FIELDS, SERVER_MANAGED_FIELDS, TAB_FIELDS, TAB_OF_FIELD, tabs_touched  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.routers import agents as agents_router  # noqa: E402
from app.schemas.agent import AgentBase, AgentUpdate  # noqa: E402
from app.services import access as access_service  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402
from app.services.tenancy import Context  # noqa: E402

PW = "correct horse"
VOICE = "agent_studio.agents.tab.voice_models"
BASIC = "agent_studio.agents.tab.basic_settings"
TOOLS_TAB = "agent_studio.agents.tab.tools"
PUBLISH = "agent_studio.agents.action.publish"
REVERT = "agent_studio.agents.action.revert_version"
TEST = "agent_studio.agents.action.test_agent"

EXPECTED_ITEMS = [
    "agent_studio.agents.tab.basic_settings",
    "agent_studio.agents.tab.voice_models",
    "agent_studio.agents.tab.tools",
    "agent_studio.agents.tab.transfers",
    "agent_studio.agents.tab.advanced_settings",
    "agent_studio.agents.tab.background_audio",
    "agent_studio.agents.tab.post_call_analysis",
    "agent_studio.agents.tab.advanced_analytics",
    "agent_studio.agents.action.test_agent",
    "agent_studio.agents.action.publish",
    "agent_studio.agents.action.revert_version",
    "agent_studio.agents.action.new_agent",
    "agent_studio.agents.action.edit_details",
    "agent_studio.agents.action.delete_agent",
    "agent_studio.tools.action.new_tool",
    "agent_studio.tools.action.edit_tool",
    "agent_studio.tools.action.delete_tool",
    "agent_studio.tools.action.test_tool",
    "agent_studio.knowledge_base.action.new_collection",
    "agent_studio.knowledge_base.action.delete_collection",
    "agent_studio.knowledge_base.action.upload_documents",
    "agent_studio.knowledge_base.action.delete_documents",
    "agent_studio.regression_tests.action.new_scenario",
    "agent_studio.regression_tests.action.build_scenario",
    "agent_studio.regression_tests.action.delete_scenario",
    "agent_studio.regression_tests.action.run_suite",
]


# ---------------------------------------------------------------- the lists
def test_the_items_are_exactly_the_agreed_list():
    assert list(cat.CAP_ITEM_KEYS) == EXPECTED_ITEMS
    assert list(cat.ALL_CAP_KEYS) == [
        "agent_studio.agents", "agent_studio.tools", "agent_studio.knowledge_base", "agent_studio.regression_tests",
    ] + EXPECTED_ITEMS
    assert len(cat.TAB_KEYS) == 8
    assert len(cat.CAP_ITEM_KEYS) == 26  # 8 tabs and 18 buttons
    for key in ("agent_studio.agents", "agent_studio.tools", "agent_studio.knowledge_base", "agent_studio.regression_tests"):
        assert key in cat.SUB_PAGE_KEYS
    assert {i.parent for i in cat.CAP_ITEMS} == {"agent_studio.agents", "agent_studio.tools", "agent_studio.knowledge_base", "agent_studio.regression_tests"}
    assert all(i.parent == i.key.rsplit(".", 2)[0] for i in cat.CAP_ITEMS)  # the key starts with its sub-page


def test_every_agent_setting_belongs_to_exactly_one_place():
    everything = set(AgentBase.model_fields) | set(AgentUpdate.model_fields)
    in_tabs = [f for fields in TAB_FIELDS.values() for f in fields]
    assert len(in_tabs) == len(set(in_tabs)), f"in two tabs: {sorted(f for f in in_tabs if in_tabs.count(f) > 1)}"
    placed = set(in_tabs) | HEADER_FIELDS | SERVER_MANAGED_FIELDS
    assert not (HEADER_FIELDS & set(in_tabs)) and not (SERVER_MANAGED_FIELDS & set(in_tabs))
    assert everything - placed == set(), f"a new agent setting has no tab: {sorted(everything - placed)}. Add it to app/models/agent_tabs.py"
    assert placed - everything == set(), f"agent_tabs.py names a setting the schema no longer has: {sorted(placed - everything)}"
    assert set(TAB_FIELDS) == set(cat.TAB_KEYS)


def test_the_tabs_the_builder_shows_own_the_settings_they_save():
    assert TAB_OF_FIELD["llm_primary"] == VOICE and TAB_OF_FIELD["stt_primary"] == VOICE and TAB_OF_FIELD["tts_primary_voice"] == VOICE
    assert TAB_OF_FIELD["system_prompt"] == BASIC and TAB_OF_FIELD["call_transfers"] == "agent_studio.agents.tab.transfers"
    assert TAB_OF_FIELD["kb_tools"] == TOOLS_TAB and TAB_OF_FIELD["mcp_servers"] == TOOLS_TAB
    assert tabs_touched(["temperature", "name", "system_prompt"]) == {VOICE, BASIC}


# ---------------------------------------------------------------- the save rule, on the helper the route calls
TAB_OF_FIELD_KEYS = set(TAB_FIELDS)


def _ctx(caps=()):
    return Context(user=SimpleNamespace(role="admin"), tenant=SimpleNamespace(id=uuid.uuid4()), pages=frozenset(), levels={"agent_studio.agents": "edit"}, caps=frozenset(caps))


def _agent(**fields):
    base = {"llm_primary": "openai", "temperature": 0.3, "system_prompt": "Hello", "name": "A", "call_transfers": []}
    base.update(fields)
    return SimpleNamespace(**base)


def test_changing_a_setting_of_a_view_tab_is_refused_with_a_message_that_names_it():
    with pytest.raises(HTTPException) as refused:
        agents_router._refuse_capped_tab_changes(_ctx([VOICE]), _agent(), {"llm_primary": "anthropic"})
    assert refused.value.status_code == 403
    assert refused.value.detail == "Voice & Models is set to View only for your organization."


def test_two_view_tabs_are_both_named():
    with pytest.raises(HTTPException) as refused:
        agents_router._refuse_capped_tab_changes(_ctx([VOICE, BASIC]), _agent(), {"llm_primary": "x", "system_prompt": "y"})
    assert "Basic Settings" in refused.value.detail and "Voice & Models" in refused.value.detail and "are set to View" in refused.value.detail


def test_a_setting_of_another_tab_or_the_header_still_saves():
    ctx = _ctx([VOICE])
    agents_router._refuse_capped_tab_changes(ctx, _agent(), {"system_prompt": "New prompt"})
    agents_router._refuse_capped_tab_changes(ctx, _agent(), {"name": "Renamed"})


def test_a_value_equal_to_the_stored_one_is_not_a_change():
    """A client that sends the whole agent is not refused for the tabs it did not touch."""
    agents_router._refuse_capped_tab_changes(_ctx([VOICE]), _agent(), {"llm_primary": "openai", "temperature": 0.3, "system_prompt": "Changed"})


def test_every_setting_of_a_view_tab_is_refused():
    for field in TAB_FIELDS[VOICE]:
        with pytest.raises(HTTPException):
            agents_router._refuse_capped_tab_changes(_ctx([VOICE]), SimpleNamespace(**{field: "stored"}), {field: "different"})


def test_with_no_cap_nothing_is_refused():
    agents_router._refuse_capped_tab_changes(_ctx(), _agent(), {"llm_primary": "anthropic", "temperature": 0.9})


def test_a_new_agent_starts_a_view_tab_at_the_server_defaults():
    data = {"llm_primary": "openai", "temperature": 0.9, "stt_primary": "deepgram", "system_prompt": "kept", "name": "kept"}
    agents_router._reset_capped_tabs(_ctx([VOICE]), data)
    assert data["system_prompt"] == "kept" and data["name"] == "kept"
    assert data["llm_primary"] == AgentBase.model_fields["llm_primary"].get_default(call_default_factory=True)
    assert data["stt_primary"] == AgentBase.model_fields["stt_primary"].get_default(call_default_factory=True)
    assert data["temperature"] == AgentBase.model_fields["temperature"].get_default(call_default_factory=True)


def test_a_new_agent_with_no_cap_keeps_what_was_sent():
    data = {"llm_primary": "openai", "temperature": 0.9}
    agents_router._reset_capped_tabs(_ctx(), data)
    assert data == {"llm_primary": "openai", "temperature": 0.9}


# ---------------------------------------------------------------- the database side and the real routes
@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture()
def env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, AccessItem.__table__, TenantAccessCap.__table__,
                  UserPageAccess.__table__, ResourceAssignment.__table__, AuthIdentity.__table__, RefreshToken.__table__, ApiAuditLog.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    maker = sessionmaker(bind=engine)

    @event.listens_for(maker, "before_flush")
    def _audit_ids(session, _ctx, _instances):  # the audit log's id has only a Postgres default (gen_random_uuid), SQLite has none
        for obj in session.new:
            if isinstance(obj, ApiAuditLog) and obj.id is None:
                obj.id = uuid.uuid4()

    with maker() as s:
        seed_catalogue(s)
        # What the Super Admin's migration seeds: one row per tab and button under the Agents sub-page.
        for index, item in enumerate(cat.CAP_ITEMS):
            s.add(AccessItem(key=item.key, name=item.name, kind=item.kind, sub_page_id=cat.sub_page_id(item.parent), sort_order=(index + 1) * 10))
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Intime IT Services", slug="intime-it-services", status="active"))
        s.commit()
        svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    client = TestClient(app, raise_server_exceptions=os.environ.get("TEST_RAISE") == "1")

    def cap(*keys):
        """The platform lowers these keys to View for the company: a sub-page by its sub_pages id, a tab or button by its item id."""
        with maker() as s:
            for key in keys:
                if key in cat.SUB_PAGE_KEYS:
                    s.add(TenantAccessCap(tenant_id=DEFAULT_TENANT_ID, sub_page_id=cat.sub_page_id(key), level="view", granted_by="tests"))
                else:
                    item_id = s.scalar(select(AccessItem.id).where(AccessItem.key == key))
                    if item_id is None:  # a key no item has: add an item for it, as a platform row the code does not know
                        item = AccessItem(key=key, name=key, kind="tab", sub_page_id=cat.sub_page_id("agent_studio.agents"))
                        s.add(item)
                        s.flush()
                        item_id = item.id
                    s.add(TenantAccessCap(tenant_id=DEFAULT_TENANT_ID, item_id=item_id, level="view", granted_by="tests"))
            s.commit()

    def set_page_level(page, level):
        with maker() as s:
            row = s.scalar(select(TenantPageAccess).where(TenantPageAccess.tenant_id == DEFAULT_TENANT_ID, TenantPageAccess.page_id == cat.page_id(page)))
            row.level = level
            s.commit()

    def person(name, grants=None):
        with maker() as s:
            user = svc.create_password_user(s, email=f"{name}@x.com", name=name, password=PW, tenant_id=DEFAULT_TENANT_ID)
            for key, level in (grants or {}).items():
                s.add(UserPageAccess(tenant_id=DEFAULT_TENANT_ID, user_id=user.id, sub_page_id=cat.sub_page_id(key), level=level))
            s.commit()
            token = svc.issue_tokens(s, user).access_token
            s.commit()
        return {"Authorization": f"Bearer {token}"}

    with maker() as s:
        admin_token = svc.issue_tokens(s, s.scalar(select(User).where(User.email == "admin@x.com"))).access_token
        s.commit()
    yield SimpleNamespace(client=client, person=person, admin={"Authorization": f"Bearer {admin_token}"}, maker=maker, cap=cap, set_page_level=set_page_level)
    app.dependency_overrides.pop(get_db, None)


def _status(env, headers, method, path, **kw):
    url = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)
    return env.client.request(method, url, headers=headers, **kw)


def test_no_caps_means_nothing_changes(env):
    with env.maker() as s:
        assert access_service.company_caps(s, DEFAULT_TENANT_ID) == frozenset()
        assert access_service.company_item_caps(s, DEFAULT_TENANT_ID) == frozenset()
        assert access_service.company_levels(s, DEFAULT_TENANT_ID) == {k: "edit" for k in cat.SUB_PAGE_KEYS}
    me = env.client.get("/api/auth/me", headers=env.admin).json()
    assert me["companyCaps"] == []
    assert me["access"] == {k: "edit" for k in cat.SUB_PAGE_KEYS}


def test_a_sub_page_cap_lowers_that_sub_page_for_the_admin_and_leaves_the_others(env):
    env.cap("agent_studio.tools")
    me = env.client.get("/api/auth/me", headers=env.admin).json()
    assert me["access"]["agent_studio.tools"] == "view"
    assert me["access"]["agent_studio.agents"] == "edit" and me["access"]["agent_studio.knowledge_base"] == "edit"
    assert me["companyAccess"]["agent_studio.tools"] == "view"
    assert "agent_studio.tools" not in me["companyCaps"]  # a sub-page is in `access`, not in the tab and button caps


def test_a_sub_page_cap_is_a_ceiling_for_what_the_admin_hands_a_user(env):
    env.cap("agent_studio.tools")
    env.person("ann")
    with env.maker() as s:
        ann = str(s.scalar(select(User.id).where(User.email == "ann@x.com")))
    refused = env.client.put(f"/api/users/{ann}/pages", json={"access": {"agent_studio.tools": "edit"}}, headers=env.admin)
    assert refused.status_code == 422 and "View only" in refused.json()["detail"]
    ok = env.client.put(f"/api/users/{ann}/pages", json={"access": {"agent_studio.tools": "view", "agent_studio.agents": "edit"}}, headers=env.admin)
    assert ok.status_code == 200


def test_a_user_holding_edit_is_lowered_to_view_by_a_cap_without_any_rewrite(env):
    headers = env.person("bob", {"agent_studio.tools": "edit", "agent_studio.agents": "edit"})
    env.cap("agent_studio.tools")
    me = env.client.get("/api/auth/me", headers=headers).json()
    assert me["access"] == {"agent_studio.tools": "view", "agent_studio.agents": "edit"}
    with env.maker() as s:
        assert s.scalar(select(UserPageAccess.level).where(UserPageAccess.sub_page_id == cat.sub_page_id("agent_studio.tools"))) == "edit"  # still stored


def test_a_sub_page_cap_refuses_a_write_through_the_real_route(env):
    env.cap("agent_studio.tools")
    assert _status(env, env.admin, "POST", "/api/tools", json={}).status_code == 403
    assert _status(env, env.admin, "GET", "/api/tools").status_code != 403


def test_a_module_at_view_still_wins_over_a_sub_page_with_no_cap(env):
    env.set_page_level("agent_studio", "view")
    me = env.client.get("/api/auth/me", headers=env.admin).json()
    assert {me["access"][k] for k in cat.CHILDREN["agent_studio"]} == {"view"}


def test_tab_and_button_caps_reach_the_browser_for_the_admin_and_for_a_user(env):
    env.cap(VOICE, PUBLISH)
    user = env.person("cat", {"agent_studio.agents": "edit"})
    for headers in (env.admin, user):
        me = env.client.get("/api/auth/me", headers=headers).json()
        assert me["companyCaps"] == sorted([VOICE, PUBLISH])


def test_an_item_this_code_does_not_know_is_ignored(env):
    env.cap("agent_studio.agents.tab.nope")
    with env.maker() as s:
        assert access_service.company_caps(s, DEFAULT_TENANT_ID) == frozenset()


def test_a_retired_item_is_ignored(env):
    env.cap(VOICE, PUBLISH)
    with env.maker() as s:
        assert access_service.company_item_caps(s, DEFAULT_TENANT_ID) == frozenset({VOICE, PUBLISH})
        s.execute(AccessItem.__table__.update().where(AccessItem.key == PUBLISH).values(is_active=False))
        s.commit()
        assert access_service.company_item_caps(s, DEFAULT_TENANT_ID) == frozenset({VOICE})


def test_every_item_the_migration_seeds_is_one_this_code_guards():
    """A row in sa_access_items with no entry in CAP_ITEMS (and so no field map or route check) would show a working switch on the
    platform screen that changes nothing here. This fails when the migration seeds a key this code does not know, or the other way."""
    import importlib.util
    import pathlib

    versions = pathlib.Path(__file__).resolve().parents[1] / "alembic" / "versions"  # this repo's copies only

    def load(name):
        spec = importlib.util.spec_from_file_location(name, next(versions.glob(f"{name}_*.py")))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    first = load("y9f5b1d3e607")  # the 8 tabs and 3 buttons
    second = load("z0a6c2e4f718")  # 15 more buttons
    seeded = [(key, kind) for key, _name, kind in first.ITEMS] + [(key, "action") for key in second.KEYS]
    assert [key for key, _kind in seeded] == list(cat.CAP_ITEM_KEYS)
    assert {kind for _key, kind in seeded} == {"tab", "action"}
    for key, kind in seeded:
        assert (key in TAB_OF_FIELD_KEYS) == (kind == "tab"), key  # every tab has a field map, a button has route checks instead
    for sub_page_key, items in second.GROUPS:  # each row sits under the sub-page this code says it sits under
        for key, _name in items:
            assert next(i for i in cat.CAP_ITEMS if i.key == key).parent == sub_page_key


@pytest.mark.parametrize(
    "cap, method, path",
    [
        (PUBLISH, "PATCH", "/api/agents/{id}/status"),
        (PUBLISH, "POST", "/api/agents/{id}/versions"),
        (REVERT, "POST", "/api/agents/{id}/versions/1/revert"),
        (TEST, "POST", "/api/agents/{id}/test-chat"),
        (TEST, "POST", "/api/agents/{id}/test-call/token"),
        (TEST, "DELETE", "/api/agents/{id}/playground-sessions/{sid}"),
        (TOOLS_TAB, "POST", "/api/agents/{id}/knowledge-collections/{cid}"),
        (TOOLS_TAB, "DELETE", "/api/agents/{id}/knowledge-collections/{cid}"),
    ],
)
def test_a_view_button_or_tab_is_refused_by_the_server_for_the_admin(env, cap, method, path):
    body = {"json": {"status": "paused"}} if path.endswith("/status") else ({"json": {"notes": ""}} if path.endswith("/versions") else ({"json": {"messages": []}} if "test-chat" in path else {}))
    before = _status(env, env.admin, method, path, **body)
    assert before.status_code != 403, "the route must pass its gate when nothing is capped"
    env.cap(cap)
    refused = _status(env, env.admin, method, path, **body)
    assert refused.status_code == 403
    assert "View only" in refused.json()["detail"]


def test_a_view_button_is_refused_for_a_user_with_edit_on_the_agents_sub_page(env):
    env.cap(PUBLISH)
    user = env.person("dee", {"agent_studio.agents": "edit"})
    assert _status(env, user, "PATCH", "/api/agents/{id}/status", json={"status": "paused"}).status_code == 403
    assert _status(env, user, "POST", "/api/agents/{id}/test-chat", json={"messages": []}).status_code != 403  # Test Agent has no cap


def test_one_capped_button_does_not_block_the_others(env):
    env.cap(PUBLISH)
    assert _status(env, env.admin, "POST", "/api/agents/{id}/test-chat", json={"messages": []}).status_code != 403
    assert _status(env, env.admin, "POST", "/api/agents/{id}/versions/1/revert").status_code != 403


def test_revert_is_refused_while_any_tab_is_view_only(env):
    env.cap(BASIC)
    refused = _status(env, env.admin, "POST", "/api/agents/{id}/versions/1/revert")
    assert refused.status_code == 403 and "Basic Settings" in refused.json()["detail"]


def test_reading_an_agent_is_never_blocked_by_a_cap(env):
    env.cap(VOICE, PUBLISH, TEST, TOOLS_TAB, REVERT, BASIC)
    for path in ("/api/agents", "/api/agents/{id}", "/api/agents/{id}/versions", "/api/agents/{id}/playground-sessions", "/api/agents/{id}/knowledge-collections"):
        assert _status(env, env.admin, "GET", path).status_code != 403, path


def test_the_public_api_status_route_checks_the_publish_cap_in_its_source():
    """The developer API sets an agent's status with an API key (no sign-in), so it needs the same cap check as the screen."""
    source = (os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/app/routers/public_v1.py")
    text_ = open(source, encoding="utf-8").read()
    body = text_[text_.index("def set_agent_status"):]
    assert "ACTION_PUBLISH in access_service.company_item_caps(db, agent.tenant_id)" in body.split("# ----")[0]
