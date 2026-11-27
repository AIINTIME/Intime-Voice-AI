"""Phase 6: the Admin manages the people of their own tenant (users, page grants, password, deactivation).

Runs on in-memory SQLite, which cannot create the business tables (ARRAY columns), so the record assignment routes are
proven by the end-to-end run against PostgreSQL instead (PRD.md 3.63). Here: the page rules, and everything about people."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.access import PAGE_KEYS, Page, SubPage, UserPageAccess  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services import team  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()


# ---------------------------------------------------------------- the page rules

def test_the_developers_page_is_never_grantable():
    assert "developers" in PAGE_KEYS and "developers" not in team.GRANTABLE_PAGES
    assert len(team.GRANTABLE_PAGES) == len(PAGE_KEYS) - 1


def test_validate_pages_orders_dedupes_and_refuses_bad_keys():
    assert team.validate_pages(["settings", "dashboard", "settings"]) == ["dashboard", "settings"]
    assert team.validate_pages([]) == []
    with pytest.raises(HTTPException) as e:
        team.validate_pages(["dashboard", "nope"])
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        team.validate_pages(["developers"])
    assert e.value.status_code == 422


def test_validate_resource_type():
    team.validate_resource_type("agent")
    with pytest.raises(HTTPException) as e:
        team.validate_resource_type("spaceship")
    assert e.value.status_code == 422


# ---------------------------------------------------------------- the people routes

@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture()
def env():
    from app.models.access import ResourceAssignment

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
        admin = svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        ann = svc.create_password_user(s, email="ann@x.com", name="Ann", password=PW, tenant_id=DEFAULT_TENANT_ID)
        zed = svc.create_password_user(s, email="zed@x.com", name="Zed", password=PW, tenant_id=OTHER)
        s.commit()
        tokens = {n: svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("ann", ann))}
        ids = {"admin": str(admin.id), "ann": str(ann.id), "zed": str(zed.id)}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    yield TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, ids, maker
    app.dependency_overrides.pop(get_db, None)


def test_list_shows_only_the_admins_own_tenant(env):
    client, h, ids, _ = env
    users = client.get("/api/users", headers=h["admin"]).json()["users"]
    assert sorted(u["email"] for u in users) == ["admin@x.com", "ann@x.com"]
    assert next(u for u in users if u["role"] == "admin")["pages"] == list(PAGE_KEYS)


def test_a_user_cannot_use_the_management_routes(env):
    client, h, ids, _ = env
    assert client.get("/api/users", headers=h["ann"]).status_code == 403
    assert client.post("/api/users", json={"name": "x", "email": "n@x.com", "password": PW}, headers=h["ann"]).status_code == 403
    assert client.put(f"/api/users/{ids['ann']}/pages", json={"pages": list(team.GRANTABLE_PAGES)}, headers=h["ann"]).status_code == 403


def test_create_a_user_is_always_a_user_in_the_admins_tenant_with_the_chosen_pages(env):
    client, h, ids, maker = env
    r = client.post(
        "/api/users",
        json={"name": "Cara", "email": "Cara@X.com", "password": PW, "pages": ["settings", "dashboard"], "role": "admin"},
        headers=h["admin"],
    )
    assert r.status_code == 201
    body = r.json()
    assert body["role"] == "user" and body["email"] == "cara@x.com" and body["pages"] == ["dashboard", "settings"]
    with maker() as s:
        assert s.scalar(select(User.tenant_id).where(User.email == "cara@x.com")) == DEFAULT_TENANT_ID
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "cara@x.com", "password": PW})
    assert login.status_code == 200 and login.json()["user"]["pages"] == ["dashboard", "settings"]


@pytest.mark.parametrize(
    "body, status",
    [
        ({"name": "x", "email": "ann@x.com", "password": PW}, 409),  # already taken
        ({"name": "x", "email": "n@x.com", "password": "short"}, 422),
        ({"name": "x", "email": "not-an-email", "password": PW}, 422),
        ({"name": "x", "email": "n@x.com", "password": PW, "pages": ["developers"]}, 422),
        ({"name": "x", "email": "n@x.com", "password": PW, "pages": ["nope"]}, 422),
    ],
)
def test_create_refuses_bad_input(env, body, status):
    client, h, _, _ = env
    assert client.post("/api/users", json=body, headers=h["admin"]).status_code == status


def test_create_a_user_emails_them_the_tenants_name_and_a_login_link(env, monkeypatch):
    from app.routers import users as users_router

    client, h, _, _ = env
    sent = []
    monkeypatch.setattr(users_router.email_service, "send_new_account_email", lambda **kw: sent.append(kw) or True)

    r = client.post("/api/users", json={"name": "Cara", "email": "cara@x.com", "password": PW}, headers=h["admin"])

    assert r.status_code == 201
    assert len(sent) == 1
    assert sent[0]["to_email"] == "cara@x.com" and sent[0]["to_name"] == "Cara" and sent[0]["tenant_name"] == "Intime IT Services"


def test_a_failed_email_send_does_not_undo_an_already_created_account(env, monkeypatch):
    """email_service.send_email's own contract is "never raises, returns False on failure"
    (app/services/email_service.py) — this proves the account creation itself doesn't depend on
    that return value: the Admin still has the password to hand over directly either way."""
    from app.routers import users as users_router

    client, h, _, maker = env
    monkeypatch.setattr(users_router.email_service, "send_new_account_email", lambda **kw: False)

    r = client.post("/api/users", json={"name": "Dev", "email": "dev@x.com", "password": PW}, headers=h["admin"])

    assert r.status_code == 201
    with maker() as s:
        assert s.scalar(select(User.id).where(User.email == "dev@x.com")) is not None


def test_pages_are_replaced_as_a_set_and_show_in_me(env):
    client, h, ids, _ = env
    r = client.put(f"/api/users/{ids['ann']}/pages", json={"pages": ["telephony", "dashboard"]}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["pages"] == ["dashboard", "telephony"]
    assert client.get("/api/auth/me", headers=h["ann"]).json()["pages"] == ["dashboard", "telephony"]
    r = client.put(f"/api/users/{ids['ann']}/pages", json={"pages": ["settings"]}, headers=h["admin"])
    assert r.json()["pages"] == ["settings"]
    assert client.get("/api/auth/me", headers=h["ann"]).json()["pages"] == ["settings"]  # the old ones are gone, not added to
    assert client.put(f"/api/users/{ids['ann']}/pages", json={"pages": []}, headers=h["admin"]).json()["pages"] == []
    got = client.get(f"/api/users/{ids['ann']}/pages", headers=h["admin"]).json()
    assert got["pages"] == [] and "developers" not in got["available"]


def test_deactivating_a_user_locks_them_out_and_revokes_their_sessions(env):
    client, h, ids, maker = env
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@x.com", "password": PW}).json()
    r = client.patch(f"/api/users/{ids['ann']}", json={"isActive": False}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["isActive"] is False
    assert client.get("/api/auth/me", headers=h["ann"]).status_code == 401
    assert client.post("/api/auth/refresh", json={"refreshToken": login["refreshToken"]}).status_code == 401
    assert client.patch(f"/api/users/{ids['ann']}", json={"isActive": True}, headers=h["admin"]).json()["isActive"] is True
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@x.com", "password": PW}).status_code == 200


def test_resetting_a_password_replaces_it_and_signs_the_user_out(env):
    client, h, ids, _ = env
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@x.com", "password": PW}).json()
    assert client.post(f"/api/users/{ids['ann']}/password", json={"password": "short"}, headers=h["admin"]).status_code == 422
    assert client.post(f"/api/users/{ids['ann']}/password", json={"password": "a brand new pass"}, headers=h["admin"]).status_code == 204
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@x.com", "password": PW}).status_code == 401
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@x.com", "password": "a brand new pass"}).status_code == 200
    assert client.post("/api/auth/refresh", json={"refreshToken": login["refreshToken"]}).status_code == 401


def test_the_walls_between_tenants_and_around_admins(env):
    client, h, ids, maker = env
    # another tenant's user looks like one that does not exist
    for method, path, body in (
        ("PATCH", f"/api/users/{ids['zed']}", {"name": "hack"}),
        ("POST", f"/api/users/{ids['zed']}/password", {"password": PW}),
        ("GET", f"/api/users/{ids['zed']}/pages", None),
        ("PUT", f"/api/users/{ids['zed']}/pages", {"pages": []}),
        ("GET", f"/api/users/{ids['zed']}/assignments", None),
    ):
        assert client.request(method, path, json=body, headers=h["admin"]).status_code == 404, (method, path)
    # an Admin account is not edited here
    for method, path, body in (
        ("PATCH", f"/api/users/{ids['admin']}", {"isActive": False}),
        ("POST", f"/api/users/{ids['admin']}/password", {"password": PW}),
        ("PUT", f"/api/users/{ids['admin']}/pages", {"pages": []}),
    ):
        assert client.request(method, path, json=body, headers=h["admin"]).status_code == 403, (method, path)
    with maker() as s:
        assert s.scalar(select(User.name).where(User.email == "zed@x.com")) == "Zed"
        assert s.scalar(select(User.is_active).where(User.email == "admin@x.com")) is True


def test_organization_is_the_real_tenant(env):
    client, h, _, _ = env
    o = client.get("/api/organization", headers=h["admin"]).json()
    assert (o["name"], o["slug"], o["status"], o["userCount"], o["adminCount"]) == ("Intime IT Services", "intime-it-services", "active", 1, 1)
