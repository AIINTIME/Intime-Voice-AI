"""The company ceiling: a company has only the pages the platform (the Super Admin application) switched on for it
(`sa_tenant_page_access`). A page the company does not have is closed for EVERYONE in it, the Admin included; a page on at
View stays at View; switching a page on switches on all of its sub-pages, and the Admin then hands them out as before.

Runs on in-memory SQLite like test_user_admin.py. Every test company starts with all pages (tests/conftest.py);
`set_company_pages` narrows that to what each test needs."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, func, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import catalogue as cat  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, TenantPageAccess, UserPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import access as access_service  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402
from tests.company_pages import set_company_pages  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()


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
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme-corp", status="active"))
        s.commit()
        svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        svc.create_password_user(s, email="ann@x.com", name="Ann", password=PW, tenant_id=DEFAULT_TENANT_ID)
        svc.create_password_user(s, email="zed@x.com", name="Zed", password=PW, role="admin", tenant_id=OTHER)
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    client = TestClient(app, raise_server_exceptions=False)

    def headers(email):
        with maker() as s:  # a fresh token each time: access is read from the database on every request
            user = s.scalar(select(User).where(User.email == email))
            token = svc.issue_tokens(s, user).access_token
            s.commit()
        return {"Authorization": f"Bearer {token}"}

    def company(pages, tenant=DEFAULT_TENANT_ID):
        with maker() as s:
            set_company_pages(s, tenant, pages)
            s.commit()

    def user_id(email):
        with maker() as s:
            return str(s.scalar(select(User.id).where(User.email == email)))

    def grant(email, grants):
        with maker() as s:
            uid = s.scalar(select(User.id).where(User.email == email))
            for key, level in grants.items():
                s.add(UserPageAccess(tenant_id=DEFAULT_TENANT_ID, user_id=uid, sub_page_id=cat.sub_page_id(key), level=level))
            s.commit()

    yield client, headers, company, user_id, grant, maker
    app.dependency_overrides.pop(get_db, None)


def _open(client, headers, method, path):
    """True if the request got past the page check (anything but 403)."""
    return client.request(method, path, headers=headers).status_code != 403


# ---------------------------------------------------------------- the lookup

def test_a_page_on_for_the_company_opens_all_its_sub_pages(env):
    _, _, company, _, _, maker = env
    company({"agent_studio": "edit", "contacts": "view"})
    with maker() as s:
        levels = access_service.company_levels(s, DEFAULT_TENANT_ID)
    assert {k for k in levels if k.startswith("agent_studio.")} == set(cat.CHILDREN["agent_studio"])
    assert all(levels[k] == "edit" for k in cat.CHILDREN["agent_studio"])
    assert levels["contacts.main"] == "view"
    assert set(levels) == set(cat.CHILDREN["agent_studio"]) | {"contacts.main"}


def test_a_company_with_no_rows_has_nothing(env):
    _, _, company, _, _, maker = env
    company({})
    with maker() as s:
        assert access_service.company_levels(s, DEFAULT_TENANT_ID) == {}
        admin = s.scalar(select(User).where(User.email == "admin@x.com"))
        assert access_service.access_for(s, admin) == {} and access_service.pages_for(s, admin) == []


def test_one_companys_pages_never_reach_another(env):
    _, _, company, _, _, maker = env
    company({"dashboard": "edit"})
    company({"contacts": "edit"}, tenant=OTHER)
    with maker() as s:
        assert set(access_service.company_levels(s, DEFAULT_TENANT_ID)) == {"dashboard.main"}
        assert set(access_service.company_levels(s, OTHER)) == {"contacts.main"}


def test_an_unknown_page_row_or_a_bad_level_is_ignored(env):
    _, _, company, _, _, maker = env
    company({"dashboard": "edit"})
    with maker() as s:
        s.add(TenantPageAccess(tenant_id=DEFAULT_TENANT_ID, page_id=cat.page_id("contacts"), level="owner"))
        s.add(TenantPageAccess(tenant_id=DEFAULT_TENANT_ID, page_id=uuid.uuid4(), level="edit"))
        s.commit()
        assert set(access_service.company_levels(s, DEFAULT_TENANT_ID)) == {"dashboard.main"}


# ---------------------------------------------------------------- the Admin and the User are both held to it

def test_the_admin_has_only_what_the_company_has(env):
    client, headers, company, _, _, _ = env
    company({"dashboard": "edit", "contacts": "view"})
    me = client.get("/api/auth/me", headers=headers("admin@x.com")).json()
    assert me["pages"] == ["dashboard", "contacts"]
    assert me["access"] == {"dashboard.main": "edit", "contacts.main": "view"}
    assert me["companyAccess"] == {"dashboard.main": "edit", "contacts.main": "view"}  # the ceiling the screens use (Settings open or not)
    assert client.get("/api/auth/me", headers=headers("ann@x.com")).json()["companyAccess"] == me["companyAccess"]  # a User sees the same ceiling


def test_an_admin_of_a_company_with_no_pages_sees_none_and_every_screen_is_refused(env):
    client, headers, company, _, _, _ = env
    company({})
    h = headers("admin@x.com")
    assert client.get("/api/auth/me", headers=h).json()["pages"] == []
    for path in ("/api/tools", "/api/contacts", "/api/calls", "/api/users", "/api/developer/api-keys", "/api/organization"):
        assert client.get(path, headers=h).status_code == 403, path


def test_a_page_the_company_does_not_have_is_refused_to_its_admin_even_by_address(env):
    client, headers, company, _, _, _ = env
    company({"agent_studio": "edit"})
    h = headers("admin@x.com")
    assert _open(client, h, "GET", "/api/tools")  # Agent Studio: on
    assert not _open(client, h, "GET", "/api/contacts")  # Contacts: not on
    assert not _open(client, h, "GET", "/api/calls/export")  # Call History export: not on


def test_view_for_the_company_means_view_for_everyone_in_it(env):
    client, headers, company, _, grant, _ = env
    company({"agent_studio": "view"})
    grant("ann@x.com", {"agent_studio.tools": "edit"})  # an old grant above the ceiling
    for who in ("admin@x.com", "ann@x.com"):
        h = headers(who)
        assert _open(client, h, "GET", "/api/tools"), who
        assert not _open(client, h, "POST", "/api/tools"), who  # changing needs Edit
    me = client.get("/api/auth/me", headers=headers("ann@x.com")).json()
    assert me["access"] == {"agent_studio.tools": "view"}


def test_a_user_grant_on_a_page_the_company_lost_does_nothing_and_comes_back_with_the_page(env):
    client, headers, company, _, grant, _ = env
    grant("ann@x.com", {"agent_studio.tools": "edit", "contacts.main": "view"})
    ann = headers("ann@x.com")
    assert _open(client, ann, "GET", "/api/tools") and _open(client, ann, "GET", "/api/contacts")
    company({"contacts": "edit"})  # Agent Studio switched off
    assert not _open(client, headers("ann@x.com"), "GET", "/api/tools")
    assert _open(client, headers("ann@x.com"), "GET", "/api/contacts")
    company({"contacts": "edit", "agent_studio": "edit"})  # switched back on: the stored grant works again
    assert _open(client, headers("ann@x.com"), "GET", "/api/tools")


def test_a_user_never_gets_more_than_the_company_even_with_every_grant(env):
    client, headers, company, _, grant, _ = env
    grant("ann@x.com", {k: "edit" for k in cat.GRANTABLE_SUB_PAGES})
    company({"dashboard": "edit"})
    me = client.get("/api/auth/me", headers=headers("ann@x.com")).json()
    assert me["pages"] == ["dashboard"] and me["access"] == {"dashboard.main": "edit"}


def test_the_admin_only_screens_follow_the_company_too(env):
    client, headers, company, _, _, _ = env
    company({"developers": "edit", "settings": "edit"})
    h = headers("admin@x.com")
    assert _open(client, h, "GET", "/api/developer/api-keys")
    assert _open(client, h, "GET", "/api/users")
    company({"settings": "edit"})  # Developers switched off
    h = headers("admin@x.com")
    assert not _open(client, h, "GET", "/api/developer/api-keys")
    assert not _open(client, h, "GET", "/api/developer/mcp")
    assert _open(client, h, "GET", "/api/users")
    company({"developers": "edit"})  # Settings switched off: no Users & Access either
    assert not _open(client, headers("admin@x.com"), "GET", "/api/users")


# ---------------------------------------------------------------- the Users & Access screen's own rules

def test_the_catalogue_tells_the_screen_what_the_company_has(env):
    client, headers, company, _, _, _ = env
    company({"settings": "edit", "agent_studio": "view", "contacts": "edit"})
    pages = {p["key"]: p for p in client.get("/api/users/access-catalogue", headers=headers("admin@x.com")).json()["pages"]}
    # (the Users & Access endpoint itself needs the Settings page, so it is switched on for this call)
    assert pages["agent_studio"]["companyLevel"] == "view" and all(s["companyLevel"] == "view" for s in pages["agent_studio"]["subPages"])
    assert pages["contacts"]["companyLevel"] == "edit"
    assert pages["dashboard"]["companyLevel"] is None and pages["dashboard"]["subPages"][0]["companyLevel"] is None


def test_the_members_list_shows_what_counts(env):
    client, headers, company, _, grant, _ = env
    grant("ann@x.com", {"agent_studio.tools": "edit", "dashboard.main": "view", "contacts.main": "edit"})
    company({"settings": "edit", "agent_studio": "view", "contacts": "edit"})
    users = {u["email"]: u for u in client.get("/api/users", headers=headers("admin@x.com")).json()["users"]}
    assert users["ann@x.com"]["access"] == {"agent_studio.tools": "view", "contacts.main": "edit"}  # dashboard closed, tools cut to view
    assert users["ann@x.com"]["pages"] == ["agent_studio", "contacts"]
    admin_access = users["admin@x.com"]["access"]
    assert set(admin_access) == set(cat.CHILDREN["settings"]) | set(cat.CHILDREN["agent_studio"]) | {"contacts.main"}
    assert admin_access["agent_studio.tools"] == "view" and admin_access["contacts.main"] == "edit"


def test_a_grant_on_a_page_the_company_does_not_have_is_refused_and_changes_nothing(env):
    client, headers, company, user_id, _, maker = env
    company({"settings": "edit", "dashboard": "edit"})
    h = headers("admin@x.com")
    r = client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"access": {"dashboard.main": "view", "contacts.main": "view"}}, headers=h)
    assert r.status_code == 422 and "not enabled for your organization" in r.json()["detail"]
    with maker() as s:
        assert s.scalar(select(func.count()).select_from(UserPageAccess)) == 0  # nothing was stored, not even the allowed half
    assert client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"access": {"dashboard.main": "view"}}, headers=h).status_code == 200


def test_edit_cannot_be_given_where_the_company_has_view_only(env):
    client, headers, company, user_id, _, _ = env
    company({"settings": "edit", "contacts": "view"})
    h = headers("admin@x.com")
    r = client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"access": {"contacts.main": "edit"}}, headers=h)
    assert r.status_code == 422 and "View only" in r.json()["detail"]
    assert client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"access": {"contacts.main": "view"}}, headers=h).status_code == 200


def test_the_older_pages_form_is_held_to_the_same_ceiling(env):
    client, headers, company, user_id, _, _ = env
    company({"settings": "edit", "contacts": "view", "dashboard": "edit"})
    h = headers("admin@x.com")
    assert client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"pages": ["dashboard"]}, headers=h).status_code == 200
    assert client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"pages": ["contacts"]}, headers=h).status_code == 422  # Edit on a view-only page
    assert client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"pages": ["simulation"]}, headers=h).status_code == 422  # not on


def test_saving_the_screen_leaves_the_grants_on_closed_pages_alone(env):
    client, headers, company, user_id, grant, maker = env
    grant("ann@x.com", {"agent_studio.tools": "edit", "dashboard.main": "view"})
    company({"settings": "edit", "dashboard": "edit"})  # Agent Studio is closed
    h = headers("admin@x.com")
    # the screen shows and sends only what counts: the dashboard, changed to edit
    r = client.put(f"/api/users/{user_id('ann@x.com')}/pages", json={"access": {"dashboard.main": "edit"}}, headers=h)
    assert r.status_code == 200 and r.json()["access"] == {"dashboard.main": "edit"}
    with maker() as s:
        stored = dict(s.execute(select(SubPage.key, UserPageAccess.level).join(SubPage, SubPage.id == UserPageAccess.sub_page_id)).all())
    assert stored == {"agent_studio.tools": "edit", "dashboard.main": "edit"}  # the closed grant is still there


def test_a_new_user_with_a_grant_past_the_company_is_refused_and_is_not_created(env):
    client, headers, company, _, _, maker = env
    company({"settings": "edit", "dashboard": "edit"})
    r = client.post(
        "/api/users",
        json={"name": "Cara", "email": "cara@x.com", "password": PW, "access": {"dashboard.main": "view", "contacts.main": "view"}},
        headers=headers("admin@x.com"),
    )
    assert r.status_code == 422
    with maker() as s:
        assert s.scalar(select(User).where(User.email == "cara@x.com")) is None
    ok = client.post("/api/users", json={"name": "Cara", "email": "cara@x.com", "password": PW, "access": {"dashboard.main": "view"}}, headers=headers("admin@x.com"))
    assert ok.status_code == 201 and ok.json()["pages"] == ["dashboard"]


def test_the_pages_answer_lists_only_what_the_admin_can_give(env):
    client, headers, company, user_id, _, _ = env
    company({"settings": "edit", "contacts": "view", "agent_studio": "edit"})
    body = client.get(f"/api/users/{user_id('ann@x.com')}/pages", headers=headers("admin@x.com")).json()
    assert "contacts" in body["available"] and "agent_studio" in body["available"] and "dashboard" not in body["available"]
    assert "contacts.main" in body["availableSubPages"] and "dashboard.main" not in body["availableSubPages"]
    assert "settings.users_access" not in body["availableSubPages"]  # still Admin only

def test_settings_at_view_refuses_every_settings_change_but_still_reads(env):
    """The Super Admin switched Settings on at View: the Admin may read the Settings tabs and change none of them. (The screens
    switch their controls off too; this is the wall behind them.)"""
    client, headers, company, user_id, _, _ = env
    company({"settings": "view"})
    h = headers("admin@x.com")
    ann = user_id("ann@x.com")
    writes = [
        ("POST", "/api/users"),
        ("PATCH", f"/api/users/{ann}"),
        ("POST", f"/api/users/{ann}/password"),
        ("PUT", f"/api/users/{ann}/pages"),
        ("POST", "/api/organization/storage/managed"),
        ("PUT", "/api/organization/storage/custom"),
        ("POST", "/api/organization/storage/test"),
        ("POST", "/api/organization/storage/restore"),
        ("PUT", "/api/settings/retention"),
        ("PUT", "/api/settings/recycle-bin"),
    ]
    for method, path in writes:
        r = client.request(method, path, json={}, headers=h)
        assert r.status_code == 403, f"{method} {path} answered {r.status_code} at View"
    assert client.get("/api/users", headers=h).status_code == 200  # reading the Users & Access tab still works
    # the same Settings page at Edit: the same calls get past the page check (they may fail later on the empty body)
    company({"settings": "edit"})
    for method, path in writes:
        assert client.request(method, path, json={}, headers=h).status_code != 403, f"{method} {path} refused at Edit"

