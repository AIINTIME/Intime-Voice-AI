"""Per-page and per-sub-page access levels (No access / View / Edit).

  * the catalogue (app/models/catalogue.py) is consistent, and the migration's frozen copy matches it
  * every page or sub-page named in a route gate exists in the catalogue
  * which level a request needs (reads need View, everything else needs Edit, a few POSTs only read)
  * the real routes: a viewer is refused every write; shared reads and sub-page splits behave as designed
  * the Admin's grant API (access map, page shorthand, Admin-only refusals)

Runs on in-memory SQLite. A request that PASSES its gate then reaches the route's own code, which finds no tables (only
users, tenants and access exist here) and answers 422/500: the tests therefore check "403 or not 403", never the body."""

import importlib.util
import os
import re
import uuid
from pathlib import Path
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.routing import APIRoute  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402
from starlette.requests import Request  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import catalogue as cat  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, UserPageAccess  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services import tenancy  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402

PW = "correct horse"
BACKEND = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------- the catalogue

def test_catalogue_shape():
    assert len(cat.PAGE_KEYS) == 15 and len(set(cat.PAGE_KEYS)) == 15
    assert len(cat.SUB_PAGE_KEYS) == len(set(cat.SUB_PAGE_KEYS)) == 36
    for page in cat.CATALOGUE:
        assert page.sub_pages, f"{page.key} needs at least one sub-page"
        for sub in page.sub_pages:
            assert sub.key.startswith(page.key + "."), (page.key, sub.key)
    ids = [cat.page_id(k) for k in cat.PAGE_KEYS] + [cat.sub_page_id(k) for k in cat.SUB_PAGE_KEYS]
    assert len(set(ids)) == len(ids)  # no two rows share an id


def test_admin_only_sub_pages_are_exactly_the_ones_a_user_must_never_get():
    assert cat.ADMIN_ONLY_SUB_PAGES == {"developers.api_keys", "developers.mcp", "settings.users_access", "settings.database_setup", "evaluations.audit_logs"}
    assert "developers" not in cat.GRANTABLE_PAGES and len(cat.GRANTABLE_PAGES) == 14
    assert not set(cat.GRANTABLE_SUB_PAGES) & cat.ADMIN_ONLY_SUB_PAGES
    # every page keeps at least one sub-page a User can be given, except Developers
    assert [p for p in cat.PAGE_KEYS if p not in cat.GRANTABLE_PAGES] == ["developers"]


def test_levels_helpers():
    assert cat.level_at_least("edit", "view") and cat.level_at_least("edit", "edit")
    assert cat.level_at_least("view", "view") and not cat.level_at_least("view", "edit")
    assert not cat.level_at_least(None, "view")
    eff = cat.effective_levels({"agent_studio.tools": "view", "agent_studio.agents": "edit", "contacts.main": "view"})
    assert eff["agent_studio"] == "edit" and eff["contacts"] == "view" and "dashboard" not in eff
    assert cat.expand_keys(["telephony", "contacts.main"]) == ["telephony.phone_numbers", "telephony.agent_mapping", "contacts.main"]


def test_the_migration_seeds_exactly_the_catalogue():
    path = next((BACKEND / "alembic" / "versions").glob("c5f1a7d93e28_*.py"))
    spec = importlib.util.spec_from_file_location("mig_c5f1", path)
    mig = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mig)
    assert mig.ID_NAMESPACE == cat.ID_NAMESPACE
    frozen = [(k, n, a, [tuple(s) for s in subs]) for k, n, a, subs in mig.CATALOGUE]
    live = [(p.key, p.name, p.admin_only, [(s.key, s.name, s.admin_only, s.server_enforced) for s in p.sub_pages]) for p in cat.CATALOGUE]
    assert frozen == live
    for key in cat.PAGE_KEYS:
        assert mig._page_id(key) == cat.page_id(key)
    for key in cat.SUB_PAGE_KEYS:
        assert mig._sub_page_id(key) == cat.sub_page_id(key)


def test_every_page_named_in_a_route_gate_exists_in_the_catalogue():
    known = set(cat.PAGE_KEYS) | set(cat.SUB_PAGE_KEYS)
    found = set()
    for path in (BACKEND / "app" / "routers").glob("*.py"):
        for line in path.read_text(encoding="utf8").splitlines():
            if "require_" in line or "_CALL_PAGES" in line:
                found.update(re.findall(r'"([a-z_]+(?:\.[a-z_]+)?)"', line))
    found -= {"admin", "edit", "view"}  # words that appear in the same lines but are not keys
    assert found, "found no gates to check"
    unknown = found - known
    # a few quoted words on those lines are not keys (router tags, sort names); real keys all contain a catalogue root
    unknown = {k for k in unknown if k.split(".")[0] in cat.PAGE_KEYS}
    assert not unknown, f"gates name pages or sub-pages that are not in the catalogue: {sorted(unknown)}"
    assert {"agent_studio.tools", "call_history.export", "evaluations.results", "outbound_campaigns.main"} <= found


# ---------------------------------------------------------------- which level a request needs

def _request(method, path, query=""):
    scope = {"type": "http", "method": method, "path": path, "query_string": query.encode(), "headers": [], "route": SimpleNamespace(path=path)}
    return Request(scope)


@pytest.mark.parametrize(
    "method, path, query, expected",
    [
        ("GET", "/api/tools", "", "view"),
        ("HEAD", "/api/tools", "", "view"),
        ("POST", "/api/tools", "", "edit"),
        ("PATCH", "/api/tools/{tool_id}", "", "edit"),
        ("DELETE", "/api/tools/{tool_id}", "", "edit"),
        ("POST", "/api/tools/{tool_id}/restore", "", "edit"),  # Deleted tools back to active
        ("POST", "/api/tools/{tool_id}/remove", "", "edit"),  # the second Delete: gone from the company
        ("POST", "/api/kb/collections/{collection_id}/retrieve", "", "view"),  # a search
        ("POST", "/api/kb/collections/{collection_id}/documents", "", "edit"),  # an upload
        ("POST", "/api/campaigns/csv-preview", "", "view"),
        ("POST", "/api/campaigns/preview-audience", "", "view"),
        ("POST", "/api/outbound/bulk-validate", "", "view"),
        ("POST", "/api/campaigns/{campaign_id}/score-leads", "dry_run=true", "view"),  # only counts
        ("POST", "/api/campaigns/{campaign_id}/score-leads", "dry_run=false", "edit"),  # spends money
        ("POST", "/api/campaigns/{campaign_id}/score-leads", "", "edit"),
        ("POST", "/api/campaigns/{campaign_id}/start", "", "edit"),  # places calls
        ("POST", "/api/calls/{call_id}/force-end", "", "edit"),
        ("POST", "/api/llm/generate", "", "edit"),  # provider cost
    ],
)
def test_level_needed(method, path, query, expected):
    assert tenancy.level_needed(_request(method, path, query)) == expected


def test_every_read_only_post_still_matches_a_real_route():
    posts = [r.path for r in app.routes if isinstance(r, APIRoute) and "POST" in r.methods]
    for suffix in tenancy.READ_LIKE_POSTS:
        assert any(p.endswith(suffix) for p in posts), f"READ_LIKE_POSTS entry {suffix} matches no POST route any more"


# ---------------------------------------------------------------- the real routes, at each level

@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture()
def env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, ResourceAssignment.__table__, AuthIdentity.__table__, RefreshToken.__table__):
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
    with maker() as s:
        seed_catalogue(s)
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Intime IT Services", slug="intime-it-services", status="active"))
        s.commit()
        svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    client = TestClient(app, raise_server_exceptions=os.environ.get("TEST_RAISE") == "1")  # TEST_RAISE=1 shows the real error behind a 500

    def person(name, grants=None):
        """A User of the default tenant holding `grants` ({sub_page_key: level}); returns the request headers."""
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
    yield client, person, {"Authorization": f"Bearer {admin_token}"}, maker
    app.dependency_overrides.pop(get_db, None)


def _gate_passes(client, headers, method, path, **kw):
    """True if the request got past the page check (anything but 403)."""
    url = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)
    return client.request(method, url, headers=headers, **kw).status_code != 403


def test_a_viewer_of_everything_is_refused_every_write(env):
    client, person, _, _ = env
    viewer = person("viewer", {key: "view" for key in cat.GRANTABLE_SUB_PAGES})
    refused, passed = [], []
    for r in app.routes:
        if not isinstance(r, APIRoute) or re.search(r"^/(api/(auth|public|v1)/|health|ready|api/background-audio/clips/\{name\}|api/telephony/vobiz/call$)", r.path):
            continue
        for method in sorted(r.methods - {"HEAD", "OPTIONS", "GET"}):
            if method == "POST" and any(r.path.endswith(s) for s in tenancy.READ_LIKE_POSTS):
                continue  # these only read: View is enough, checked in test_level_needed
            (passed if _gate_passes(client, viewer, method, r.path) else refused).append((method, r.path))
    assert len(refused) > 50, "the sweep should have seen the app's write routes"
    assert not passed, f"a viewer got past the page check on writes: {passed}"


def test_an_editor_of_everything_is_still_refused_the_admin_only_routes(env):
    client, person, _, _ = env
    editor = person("editor", {key: "edit" for key in cat.GRANTABLE_SUB_PAGES})
    for method, path in (("GET", "/api/developer/api-keys"), ("POST", "/api/developer/api-keys"), ("GET", "/api/users"),
                         ("POST", "/api/phone-numbers/purchase"), ("DELETE", "/api/scheduled-calls")):
        assert not _gate_passes(client, editor, method, path), (method, path)


def test_a_row_for_an_admin_only_sub_page_never_gives_access(env):
    client, person, _, _ = env
    sneaky = person("sneaky", {"developers.api_keys": "edit", "developers.mcp": "edit", "settings.users_access": "edit", "evaluations.audit_logs": "edit"})
    me = client.get("/api/auth/me", headers=sneaky).json()
    assert me["pages"] == [] and me["access"] == {}
    assert not _gate_passes(client, sneaky, "GET", "/api/developer/api-keys")
    assert not _gate_passes(client, sneaky, "GET", "/api/users")


def test_the_admin_has_every_sub_page_at_edit_with_no_rows(env):
    client, _, admin, maker = env
    me = client.get("/api/auth/me", headers=admin).json()
    assert me["pages"] == list(cat.PAGE_KEYS)
    assert me["access"] == {key: "edit" for key in cat.SUB_PAGE_KEYS}
    with maker() as s:
        assert s.scalar(select(UserPageAccess.id).limit(1)) is None


@pytest.mark.parametrize(
    "grants, method, path, allowed",
    [
        # Agent Studio is split four ways
        ({"agent_studio.tools": "view"}, "GET", "/api/tools", True),
        ({"agent_studio.tools": "view"}, "POST", "/api/tools", False),
        ({"agent_studio.tools": "edit"}, "POST", "/api/tools", True),
        ({"agent_studio.tools": "edit"}, "GET", "/api/kb/collections", False),
        ({"agent_studio.tools": "edit"}, "GET", "/api/regression/scenarios", False),
        ({"agent_studio.knowledge_base": "edit"}, "POST", "/api/kb/collections", True),
        ({"agent_studio.knowledge_base": "edit"}, "POST", "/api/tools", False),
        # the agent builder can READ tools and knowledge bases to pick from, but not change them
        ({"agent_studio.agents": "view"}, "GET", "/api/tools", True),
        ({"agent_studio.agents": "view"}, "GET", "/api/kb/collections", True),
        ({"agent_studio.agents": "edit"}, "POST", "/api/tools", False),
        ({"agent_studio.agents": "edit"}, "POST", "/api/kb/collections", False),
        ({"agent_studio.agents": "view"}, "POST", "/api/agents", False),
        ({"agent_studio.agents": "edit"}, "POST", "/api/agents", True),
        # shared reads: calls are readable from many pages, writes are not
        ({"dashboard.main": "view"}, "GET", "/api/calls", True),
        ({"evaluations.results": "view"}, "GET", "/api/calls", True),
        ({"dashboard.main": "edit"}, "PATCH", "/api/calls/{id}", False),
        ({"outbound_campaigns.main": "edit"}, "PATCH", "/api/calls/{id}", True),
        ({"outbound_campaigns.main": "view"}, "PATCH", "/api/calls/{id}", False),
        # Call History has three parts
        ({"call_history.calls": "view"}, "GET", "/api/calls/export", False),
        ({"call_history.export": "view"}, "GET", "/api/calls/export", True),
        ({"call_history.calls": "edit"}, "POST", "/api/calls/{id}/force-end", True),
        ({"call_history.export": "edit"}, "POST", "/api/calls/{id}/force-end", False),
        ({"call_history.calls": "edit"}, "POST", "/api/outbound/bulk-call", False),
        ({"call_history.bulk_and_scheduled": "edit"}, "POST", "/api/outbound/bulk-call", True),
        # contacts: readable from several pages, changed only from Contacts
        ({"call_history.calls": "view"}, "GET", "/api/contacts", True),
        ({"call_history.calls": "edit"}, "POST", "/api/contacts", False),
        ({"contacts.main": "edit"}, "POST", "/api/contacts", True),
        ({"contacts.main": "view"}, "POST", "/api/contacts", False),
        # telephony has two parts
        ({"telephony.agent_mapping": "view"}, "GET", "/api/phone-numbers", False),
        ({"telephony.agent_mapping": "view"}, "GET", "/api/agent-routing-rules", True),
        ({"telephony.phone_numbers": "edit"}, "POST", "/api/agent-routing-rules", False),
        # evaluations
        ({"evaluations.results": "view"}, "GET", "/api/evaluators", True),
        ({"evaluations.results": "view"}, "GET", "/api/evaluators/results", True),
        ({"evaluations.evaluators": "view"}, "GET", "/api/evaluators/results", False),
        ({"evaluations.results": "edit"}, "POST", "/api/evaluators", False),
        ({"evaluations.evaluators": "edit"}, "POST", "/api/evaluators", True),
        # campaigns: running them and reading their results are different grants
        ({"campaign_results.main": "view"}, "GET", "/api/campaigns", True),
        ({"campaign_results.main": "edit"}, "POST", "/api/campaigns", False),
        ({"campaign_results.main": "edit"}, "PATCH", "/api/campaigns/{id}/lead-rubric", True),
        ({"outbound_campaigns.main": "edit"}, "POST", "/api/campaigns/{id}/start", True),
        ({"outbound_campaigns.main": "view"}, "POST", "/api/campaigns/{id}/start", False),
        ({"outbound_campaigns.main": "view"}, "POST", "/api/campaigns/csv-preview", True),  # a preview only reads
        # one-page areas
        ({"integrations.main": "view"}, "GET", "/api/integrations", True),
        ({"integrations.main": "view"}, "POST", "/api/integrations/{id}/test", False),
        ({"customer_support.main": "view"}, "GET", "/api/support/tickets", True),
        ({"customer_support.main": "view"}, "POST", "/api/support/tickets", False),
        ({"dashboard.main": "view"}, "GET", "/api/dashboard/kpis", True),
        ({"contacts.main": "edit"}, "GET", "/api/dashboard/kpis", False),
    ],
)
def test_the_gate_follows_the_sub_page_and_the_level(env, grants, method, path, allowed):
    client, person, _, _ = env
    headers = person("p" + uuid.uuid4().hex[:8], grants)
    kw = {"json": {}} if method in ("POST", "PATCH", "PUT") else {}
    assert _gate_passes(client, headers, method, path, **kw) is allowed


# ---------------------------------------------------------------- the Admin's grant API

def _uid(maker, email):
    with maker() as s:
        return str(s.scalar(select(User.id).where(User.email == email)))


def test_put_access_stores_levels_per_sub_page_and_shows_them_everywhere(env):
    client, person, admin, maker = env
    ann_headers = person("ann")
    ann = _uid(maker, "ann@x.com")
    body = {"access": {"agent_studio.agents": "edit", "agent_studio.tools": "view", "contacts.main": "view"}}
    r = client.put(f"/api/users/{ann}/pages", json=body, headers=admin)
    assert r.status_code == 200
    out = r.json()
    assert out["access"] == {"agent_studio.agents": "edit", "agent_studio.tools": "view", "contacts.main": "view"}
    assert out["pages"] == ["agent_studio", "contacts"]
    assert "developers.api_keys" not in out["availableSubPages"] and "agent_studio.tools" in out["availableSubPages"]
    assert client.get(f"/api/users/{ann}/pages", headers=admin).json()["access"] == out["access"]
    member = next(u for u in client.get("/api/users", headers=admin).json()["users"] if u["id"] == ann)
    assert member["access"] == out["access"] and member["pages"] == ["agent_studio", "contacts"]
    # the same token sees the change at once: access is read on every request, not frozen into the token
    assert client.get("/api/auth/me", headers=ann_headers).json()["access"] == out["access"]


def test_a_changed_level_replaces_the_old_one_and_a_left_out_sub_page_loses_access(env):
    client, person, admin, maker = env
    person("ann")
    ann = _uid(maker, "ann@x.com")
    client.put(f"/api/users/{ann}/pages", json={"access": {"contacts.main": "view", "dashboard.main": "edit"}}, headers=admin)
    r = client.put(f"/api/users/{ann}/pages", json={"access": {"contacts.main": "edit"}}, headers=admin)
    assert r.json()["access"] == {"contacts.main": "edit"}
    with maker() as s:
        rows = s.execute(select(SubPage.key, UserPageAccess.level).join(SubPage, SubPage.id == UserPageAccess.sub_page_id)).all()
    assert rows == [("contacts.main", "edit")]  # one row, updated in place; the other is gone
    assert client.put(f"/api/users/{ann}/pages", json={"access": {}}, headers=admin).json()["access"] == {}


def test_a_page_key_sets_all_its_sub_pages_and_a_sub_page_key_overrides_it(env):
    client, person, admin, maker = env
    person("ann")
    ann = _uid(maker, "ann@x.com")
    r = client.put(f"/api/users/{ann}/pages", json={"access": {"agent_studio": "edit", "agent_studio.tools": "view"}}, headers=admin)
    assert r.json()["access"] == {
        "agent_studio.agents": "edit", "agent_studio.tools": "view",
        "agent_studio.knowledge_base": "edit", "agent_studio.regression_tests": "edit",
    }
    # Settings as a whole gives every tab a User can have, never Users & Access
    r = client.put(f"/api/users/{ann}/pages", json={"access": {"settings": "view"}}, headers=admin)
    assert "settings.users_access" not in r.json()["access"] and "settings.billing_usage" in r.json()["access"]


def test_the_older_pages_form_still_works_and_gives_edit(env):
    client, person, admin, maker = env
    person("ann")
    ann = _uid(maker, "ann@x.com")
    r = client.put(f"/api/users/{ann}/pages", json={"pages": ["telephony", "dashboard"]}, headers=admin)
    assert r.json()["pages"] == ["dashboard", "telephony"]
    assert r.json()["access"] == {"dashboard.main": "edit", "telephony.phone_numbers": "edit", "telephony.agent_mapping": "edit"}


@pytest.mark.parametrize(
    "body",
    [
        {"access": {"developers.api_keys": "edit"}},  # Admin-only sub-page
        {"access": {"developers": "view"}},  # Admin-only page
        {"access": {"settings.users_access": "view"}},
        {"access": {"evaluations.audit_logs": "view"}},
        {"access": {"nope.main": "view"}},  # unknown key
        {"access": {"contacts.main": "owner"}},  # unknown level
        {"access": {"contacts.main": "none"}},  # "no access" is the absence of a row, not a level
        {"pages": ["developers"]},
        {},  # neither form
    ],
)
def test_bad_grants_are_refused_and_change_nothing(env, body):
    client, person, admin, maker = env
    person("ann")
    ann = _uid(maker, "ann@x.com")
    client.put(f"/api/users/{ann}/pages", json={"access": {"dashboard.main": "view"}}, headers=admin)
    assert client.put(f"/api/users/{ann}/pages", json=body, headers=admin).status_code == 422
    assert client.get(f"/api/users/{ann}/pages", headers=admin).json()["access"] == {"dashboard.main": "view"}


def test_create_a_user_with_levels_and_a_bad_grant_leaves_no_user_behind(env):
    client, _, admin, maker = env
    ok = client.post("/api/users", json={"name": "Cara", "email": "cara@x.com", "password": PW, "access": {"contacts.main": "view", "dashboard.main": "edit"}}, headers=admin)
    assert ok.status_code == 201 and ok.json()["access"] == {"contacts.main": "view", "dashboard.main": "edit"}
    bad = client.post("/api/users", json={"name": "Dan", "email": "dan@x.com", "password": PW, "access": {"developers.mcp": "edit"}}, headers=admin)
    assert bad.status_code == 422
    with maker() as s:
        assert s.scalar(select(User.id).where(User.email == "dan@x.com")) is None


def test_a_user_cannot_use_the_grant_api_even_with_every_page(env):
    client, person, _, maker = env
    editor = person("editor", {key: "edit" for key in cat.GRANTABLE_SUB_PAGES})
    target = _uid(maker, "editor@x.com")
    assert client.put(f"/api/users/{target}/pages", json={"access": {"contacts.main": "edit"}}, headers=editor).status_code == 403


def test_the_access_catalogue_is_served_to_an_admin_only(env):
    client, person, admin, _ = env
    out = client.get("/api/users/access-catalogue", headers=admin).json()
    assert [p["key"] for p in out["pages"]] == list(cat.PAGE_KEYS)
    subs = [s for p in out["pages"] for s in p["subPages"]]
    assert [s["key"] for s in subs] == list(cat.SUB_PAGE_KEYS) and len(subs) == 36
    by_key = {s["key"]: s for s in subs}
    assert by_key["developers.api_keys"]["adminOnly"] is True and by_key["agent_studio.tools"]["adminOnly"] is False
    assert by_key["second_brain.prompt_builder"]["serverEnforced"] is False and by_key["agent_studio.tools"]["serverEnforced"] is True
    assert by_key["settings.database_setup"]["adminOnly"] is True
    assert next(p for p in out["pages"] if p["key"] == "developers")["adminOnly"] is True
    user = person("someone", {key: "edit" for key in cat.GRANTABLE_SUB_PAGES})
    assert client.get("/api/users/access-catalogue", headers=user).status_code == 403
    assert client.get("/api/users/access-catalogue").status_code == 401
