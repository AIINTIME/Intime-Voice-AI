"""The do-not-call list API (/api/do-not-call): who may use it, tenants kept apart, history kept, contact switch kept in sync."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import catalogue as cat  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, TenantPageAccess, UserPageAccess  # noqa: E402
from app.models.do_not_call import DoNotCallNumber  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()


@pytest.fixture(autouse=True)
def _config(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    monkeypatch.setattr(settings, "dial_gateway_mode", "off")


@pytest.fixture()
def env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (
        Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__,
        ResourceAssignment.__table__, AuthIdentity.__table__, RefreshToken.__table__, DoNotCallNumber.__table__,
    ):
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
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Sharma Traders", slug="sharma", status="active"))
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme", status="active"))
        s.commit()
        admin = svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        staff = svc.create_password_user(s, email="staff@x.com", name="Staff", password=PW, tenant_id=DEFAULT_TENANT_ID)
        nopage = svc.create_password_user(s, email="nopage@x.com", name="NoPage", password=PW, tenant_id=DEFAULT_TENANT_ID)
        boss2 = svc.create_password_user(s, email="boss@acme.com", name="Boss", password=PW, role="admin", tenant_id=OTHER)
        s.commit()
        # may use Contacts, not remove numbers
        s.add(UserPageAccess(user_id=staff.id, tenant_id=DEFAULT_TENANT_ID, sub_page_id=cat.sub_page_id("contacts.main"), level="edit"))
        s.commit()
        tokens = {n: svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("staff", staff), ("nopage", nopage), ("boss2", boss2))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    yield TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker
    app.dependency_overrides.pop(get_db, None)


def test_the_list_needs_a_login_and_the_contacts_page(env):
    client, h, _ = env
    assert client.get("/api/do-not-call").status_code in (401, 403)
    assert client.get("/api/do-not-call", headers=h["nopage"]).status_code == 403
    assert client.post("/api/do-not-call", json={"phone": "+919876543210"}, headers=h["nopage"]).status_code == 403
    assert client.get("/api/do-not-call", headers=h["staff"]).status_code == 200


def test_add_then_list_shows_the_number_and_the_gateway_mode(env, monkeypatch):
    client, h, _ = env
    monkeypatch.setattr(settings, "dial_gateway_mode", "shadow")
    r = client.post("/api/do-not-call", json={"phone": "+91 98765 43210", "reason": "requested", "note": "Asked on the phone"}, headers=h["staff"])
    assert r.status_code == 201
    body = r.json()
    assert body["phone"] == "+919876543210" and body["reason"] == "requested" and body["removedAt"] is None
    listed = client.get("/api/do-not-call", headers=h["staff"]).json()
    assert listed["total"] == 1 and listed["gatewayMode"] == "shadow" and listed["items"][0]["phone"] == "+919876543210"
    assert "name" not in listed["items"][0]  # numbers only


def test_adding_the_same_number_twice_keeps_one_row(env):
    client, h, maker = env
    for variant in ("+91 98765 43210", "919876543210"):
        assert client.post("/api/do-not-call", json={"phone": variant}, headers=h["staff"]).status_code == 201
    with maker() as s:
        assert len(s.scalars(select(DoNotCallNumber)).all()) == 1


@pytest.mark.parametrize("phone", ["12345", "abc", "1" * 20, ""])
def test_a_bad_number_is_refused(env, phone):
    client, h, _ = env
    assert client.post("/api/do-not-call", json={"phone": phone}, headers=h["staff"]).status_code == 422


def test_search_finds_part_of_a_number(env):
    client, h, _ = env
    for n in ("+91 98765 43210", "+91 90000 11111"):
        client.post("/api/do-not-call", json={"phone": n}, headers=h["staff"])
    found = client.get("/api/do-not-call", params={"q": "43210"}, headers=h["staff"]).json()
    assert found["total"] == 1 and found["items"][0]["phone"] == "+919876543210"


def test_only_an_admin_may_remove_and_a_reason_is_required(env):
    client, h, maker = env
    number_id = client.post("/api/do-not-call", json={"phone": "+919876543210"}, headers=h["staff"]).json()["id"]
    assert client.post(f"/api/do-not-call/{number_id}/remove", json={"reason": "Customer agreed"}, headers=h["staff"]).status_code == 403
    assert client.post(f"/api/do-not-call/{number_id}/remove", json={"reason": ""}, headers=h["admin"]).status_code == 422
    r = client.post(f"/api/do-not-call/{number_id}/remove", json={"reason": "Customer agreed to be called"}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["removedAt"] is not None and r.json()["removalReason"] == "Customer agreed to be called"
    again = client.post(f"/api/do-not-call/{number_id}/remove", json={"reason": "Customer agreed"}, headers=h["admin"])
    assert again.status_code == 409
    assert client.get("/api/do-not-call", headers=h["staff"]).json()["total"] == 0
    with_removed = client.get("/api/do-not-call", params={"include_removed": True}, headers=h["staff"]).json()
    assert with_removed["total"] == 1  # the history is kept
    with maker() as s:
        row = s.scalar(select(DoNotCallNumber))
        assert row.removed_by_user_id is not None


def test_one_tenant_cannot_see_or_remove_anothers_numbers(env):
    client, h, _ = env
    number_id = client.post("/api/do-not-call", json={"phone": "+919876543210"}, headers=h["staff"]).json()["id"]
    assert client.get("/api/do-not-call", headers=h["boss2"]).json()["total"] == 0
    assert client.post(f"/api/do-not-call/{number_id}/remove", json={"reason": "not mine to remove"}, headers=h["boss2"]).status_code == 404
    assert client.get("/api/do-not-call", headers=h["staff"]).json()["total"] == 1
