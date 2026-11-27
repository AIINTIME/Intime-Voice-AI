"""Every business route is locked: a sweep over the REAL app's routes (no route can be added unguarded without this failing).

  * no token                      -> 401
  * a User with no pages          -> 403
  * a User with every page        -> 403 on the Admin-only routes
  * a tenant that is not active   -> 401, even with a valid token

The routes that are public on purpose, or guarded by something other than a login, are listed in PUBLIC below, with why.
Runs on in-memory SQLite (only users, tenants and page access are needed: every request is refused before its own code runs)."""

import os
import re
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.routing import APIRoute  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.access import Page, SubPage, UserPageAccess  # noqa: E402
from app.models.catalogue import GRANTABLE_SUB_PAGES, sub_page_id  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import auth as svc  # noqa: E402

# Public on purpose, or guarded by something other than a login token. Each entry says why.
PUBLIC = [
    (r"^/api/background-audio/clips/\{name\}$", "the platform's bundled sound-effect files, played by a browser <audio> tag that cannot send a token (a fixed catalog)"),
    (r"^/health$", "the container health check: answers 200 with no data"),
    (r"^/ready$", "the container readiness check: answers 200/503 based on DB connectivity, no login involved"),
    (r"^/api/auth/", "the login API itself: register, login, refresh, logout, and the signed-in user's own profile (own checks)"),
    (r"^/api/public/", "the website's landing-page demo (public by design, bound to the default tenant)"),
    (r"^/api/v1/", "the public API, guarded by an API key (tests/test_developer_api.py proves every route needs one)"),
    (r"^/api/telephony/vobiz/call$", "accepts a login token OR an API key with write:calls; checked in tests/test_outbound_call_access.py"),
]

# Admin-only on top of a login: a User holding EVERY page is still refused.
ADMIN_ONLY = [
    ("GET", r"^/api/developer/"),
    ("POST", r"^/api/developer/"),
    ("PATCH", r"^/api/developer/"),
    ("POST", r"^/api/phone-numbers/purchase$"),
    ("DELETE", r"^/api/scheduled-calls$"),
    # Users & Access: managing people, page grants and record assignments is the Admin's job alone.
    *[(m, r"^/api/(users|assignments|organization)") for m in ("GET", "POST", "PATCH", "PUT", "DELETE")],
]

PW = "correct horse"


def _routes():
    out = []
    for r in app.routes:
        if not isinstance(r, APIRoute):
            continue
        if any(re.search(pattern, r.path) for pattern, _ in PUBLIC):
            continue
        for method in sorted(r.methods - {"HEAD", "OPTIONS"}):
            out.append((method, r.path))
    return out


def _url(path):
    return re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)


ROUTES = _routes()


@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture()
def env():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__):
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
        admin = svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        nobody = svc.create_password_user(s, email="nobody@x.com", name="Nobody", password=PW, tenant_id=DEFAULT_TENANT_ID)
        everything = svc.create_password_user(s, email="everything@x.com", name="Everything", password=PW, tenant_id=DEFAULT_TENANT_ID)
        for key in GRANTABLE_SUB_PAGES:  # every sub-page an Admin can give, at Edit (the Admin-only ones can never be given)
            s.add(UserPageAccess(tenant_id=DEFAULT_TENANT_ID, user_id=everything.id, sub_page_id=sub_page_id(key), level="edit"))
        s.commit()
        tokens = {name: svc.issue_tokens(s, u).access_token for name, u in (("admin", admin), ("nobody", nobody), ("everything", everything))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    yield TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker
    app.dependency_overrides.pop(get_db, None)


def test_there_are_routes_to_check():
    assert len(ROUTES) > 80  # the sweep is only meaningful if it really sees the app's routes


def test_every_business_route_refuses_a_request_with_no_token(env):
    client, _, _ = env
    bad = []
    for method, path in ROUTES:
        r = client.request(method, _url(path))
        if r.status_code != 401:
            bad.append((method, path, r.status_code))
    assert not bad, f"routes that did NOT answer 401 without a token: {bad}"


def test_every_business_route_refuses_a_user_who_has_no_page(env):
    client, headers, _ = env
    bad = []
    for method, path in ROUTES:
        r = client.request(method, _url(path), headers=headers["nobody"])
        if r.status_code != 403:
            bad.append((method, path, r.status_code))
    assert not bad, f"routes that did NOT answer 403 to a user with no pages: {bad}"


def test_admin_only_routes_refuse_a_user_even_with_every_page(env):
    client, headers, _ = env
    checked = 0
    for method, path in ROUTES:
        if not any(method == m and re.search(p, path) for m, p in ADMIN_ONLY):
            continue
        checked += 1
        r = client.request(method, _url(path), headers=headers["everything"])
        assert r.status_code == 403, (method, path, r.status_code)
    assert checked >= 8  # the Developers routes, number purchase and clear-the-whole-queue


@pytest.mark.parametrize("status", ["onboarding", "suspended"])
def test_a_tenant_that_is_not_active_is_locked_out_of_every_route(env, status):
    client, headers, maker = env
    with maker() as s:
        s.get(Tenant, DEFAULT_TENANT_ID).status = status
        s.commit()
    bad = []
    for method, path in ROUTES:
        r = client.request(method, _url(path), headers=headers["admin"])
        if r.status_code != 401:
            bad.append((method, path, r.status_code))
    assert not bad, f"routes still open to a {status} tenant: {bad}"
