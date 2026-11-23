"""Dashboard-access switch (users.subscribed): off by default, switched on/off by a super admin only, shown on /me.
Runs on in-memory SQLite like test_auth."""

import os
import uuid

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import MetaData, create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User, UserConsent  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services.auth import create_password_user  # noqa: E402


@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    monkeypatch.setattr(settings, "allow_signup", True)


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (User.__table__, AuthIdentity.__table__, RefreshToken.__table__, UserConsent.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None and "gen_random_uuid" in str(col.server_default.arg):
                col.server_default = None
    md.create_all(engine)
    with sessionmaker(bind=engine)() as session:
        yield session


@pytest.fixture()
def client(db):
    app = FastAPI()
    app.include_router(auth_router.router)
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def _register(client, email, name="X"):
    r = client.post("/api/auth/register", json={"name": name, "email": email, "password": "correct horse"})
    assert r.status_code == 201, r.text
    return r.json()


def _h(session):
    return {"Authorization": f"Bearer {session['accessToken']}"}


@pytest.fixture()
def people(client, db):
    # Sign-ups are always Users now, so the super admin is created directly (like scripts/create_user.py does).
    create_password_user(db, email="boss@example.com", name="Boss", password="correct horse", role="super_admin")
    db.commit()
    boss = client.post("/api/auth/login", json={"email": "boss@example.com", "password": "correct horse"}).json()
    ann = _register(client, "ann@example.com", "Ann")         # sign-ups are Users
    bob = _register(client, "bob@example.com", "Bob")
    assert boss["user"]["role"] == "super_admin" and ann["user"]["role"] == "user"
    return boss, ann, bob


def test_everyone_starts_unsubscribed(people):
    for p in people:
        assert p["user"]["subscribed"] is False


def test_me_and_login_carry_the_switch(client, people):
    boss, ann, _ = people
    assert client.get("/api/auth/me", headers=_h(ann)).json()["subscribed"] is False
    assert client.post("/api/auth/login", json={"email": "ann@example.com", "password": "correct horse"}).json()["user"]["subscribed"] is False


def test_super_admin_can_switch_an_account_on_and_off(client, people):
    boss, ann, _ = people
    r = client.patch(f"/api/auth/users/{ann['user']['id']}/subscription", json={"subscribed": True}, headers=_h(boss))
    assert r.status_code == 200 and r.json()["subscribed"] is True and r.json()["email"] == "ann@example.com"
    # the person sees it on their next /me and on a fresh login
    assert client.get("/api/auth/me", headers=_h(ann)).json()["subscribed"] is True
    assert client.post("/api/auth/login", json={"email": "ann@example.com", "password": "correct horse"}).json()["user"]["subscribed"] is True
    # switching off takes it away again
    r = client.patch(f"/api/auth/users/{ann['user']['id']}/subscription", json={"subscribed": False}, headers=_h(boss))
    assert r.json()["subscribed"] is False
    assert client.get("/api/auth/me", headers=_h(ann)).json()["subscribed"] is False


def test_switching_one_account_leaves_the_others_alone(client, people):
    boss, ann, bob = people
    client.patch(f"/api/auth/users/{ann['user']['id']}/subscription", json={"subscribed": True}, headers=_h(boss))
    assert client.get("/api/auth/me", headers=_h(bob)).json()["subscribed"] is False


def test_only_a_super_admin_can_switch_or_list(client, people):
    boss, ann, bob = people
    target = f"/api/auth/users/{bob['user']['id']}/subscription"
    assert client.patch(target, json={"subscribed": True}, headers=_h(ann)).status_code == 403   # a User can't
    assert client.patch(target, json={"subscribed": True}).status_code == 401                    # nor can a stranger
    assert client.get("/api/auth/users", headers=_h(ann)).status_code == 403
    assert client.get("/api/auth/users").status_code == 401
    assert client.get("/api/auth/me", headers=_h(bob)).json()["subscribed"] is False             # and nothing changed


def test_an_account_cannot_switch_itself_on(client, people):
    _, ann, _ = people
    assert client.patch(f"/api/auth/users/{ann['user']['id']}/subscription", json={"subscribed": True}, headers=_h(ann)).status_code == 403
    assert client.get("/api/auth/me", headers=_h(ann)).json()["subscribed"] is False


def test_super_admin_account_cannot_be_switched(client, people):
    boss, _, _ = people
    r = client.patch(f"/api/auth/users/{boss['user']['id']}/subscription", json={"subscribed": False}, headers=_h(boss))
    assert r.status_code == 400 and "always" in r.json()["detail"]


def test_unknown_account_is_a_404(client, people):
    boss, _, _ = people
    assert client.patch(f"/api/auth/users/{uuid.uuid4()}/subscription", json={"subscribed": True}, headers=_h(boss)).status_code == 404
    assert client.patch("/api/auth/users/not-a-uuid/subscription", json={"subscribed": True}, headers=_h(boss)).status_code == 422


def test_list_shows_every_account_with_its_switch(client, people):
    boss, ann, bob = people
    client.patch(f"/api/auth/users/{bob['user']['id']}/subscription", json={"subscribed": True}, headers=_h(boss))
    rows = client.get("/api/auth/users", headers=_h(boss)).json()
    assert sorted(r["email"] for r in rows) == ["ann@example.com", "bob@example.com", "boss@example.com"]
    assert {r["email"]: r["subscribed"] for r in rows} == {"boss@example.com": False, "ann@example.com": False, "bob@example.com": True}
    boss_row = next(r for r in rows if r["email"] == "boss@example.com")
    assert boss_row["roleLabel"] == "Super Admin" and set(boss_row) >= {"id", "name", "role", "isActive", "lastLoginAt", "createdAt"}
    assert "passwordHash" not in boss_row and "password_hash" not in boss_row     # never leaks credentials


def test_switch_must_be_a_real_boolean(client, people):
    boss, ann, _ = people
    assert client.patch(f"/api/auth/users/{ann['user']['id']}/subscription", json={}, headers=_h(boss)).status_code == 422
    assert client.patch(f"/api/auth/users/{ann['user']['id']}/subscription", json={"subscribed": "maybe"}, headers=_h(boss)).status_code == 422
