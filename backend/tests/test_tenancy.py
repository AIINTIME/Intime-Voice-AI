"""Phase 3: login and sign-up take a tenant, only active tenants get in, pages and records are scoped.
Runs on in-memory SQLite (users, tenants, page access, assignments and `tools` as the sample record table)."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi import APIRouter, Depends, FastAPI, HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.models.access import PAGE_KEYS, Page, ResourceAssignment, SubPage, UserPageAccess  # noqa: E402
from app.models.catalogue import sub_page_id  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402
from app.models.api_key import ApiKey  # noqa: E402
from app.models.call import Call  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.tool import Tool  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services import access, tenancy  # noqa: E402
from app.services import auth as svc  # noqa: E402

PW = "correct horse"
A, B, C, D = DEFAULT_TENANT_ID, uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
GENERIC = "Invalid tenant, email or password."


@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    monkeypatch.setattr(settings, "allow_signup", True)


def _user(db, email, tenant_id, role="user"):
    return svc.create_password_user(db, email=email, name=email.split("@")[0], password=PW, role=role, tenant_id=tenant_id)


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, SubPage.__table__, UserPageAccess.__table__, ResourceAssignment.__table__,
                  AuthIdentity.__table__, RefreshToken.__table__, Tool.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    with sessionmaker(bind=engine)() as s:
        seed_catalogue(s)
        s.add_all([
            Tenant(id=A, name="Intime IT Services", slug="intime-it-services", status="active"),
            Tenant(id=B, name="Acme Corp", slug="acme-corp", status="active"),
            Tenant(id=C, name="Onboarding Co", slug="onboarding-co", status="onboarding"),
            Tenant(id=D, name="Suspended Co", slug="suspended-co", status="suspended"),
        ])
        s.commit()
        _user(s, "admin.a@x.com", A, "admin")
        _user(s, "ann@x.com", A)
        _user(s, "bob@x.com", A)
        _user(s, "admin.b@x.com", B, "admin")
        _user(s, "cat@x.com", C)
        _user(s, "dan@x.com", D)
        s.commit()
        yield s


def _app(db):
    app = FastAPI()
    app.include_router(auth_router.router)
    t = APIRouter(prefix="/t")

    @t.get("/contacts-page")
    def contacts_page(ctx: tenancy.Context = Depends(tenancy.require_page("contacts"))):
        return {"tenant": ctx.tenant.slug}

    @t.get("/admin-only")
    def admin_only(ctx: tenancy.Context = Depends(tenancy.require_admin)):
        return {"ok": True}

    @t.get("/tools")
    def tools(ctx: tenancy.Context = Depends(tenancy.get_context), db: Session = Depends(get_db)):
        return sorted(db.scalars(tenancy.scope(select(Tool.name), Tool, ctx)))

    @t.get("/tools/{tool_id}")
    def tool(tool_id: uuid.UUID, ctx: tenancy.Context = Depends(tenancy.get_context), db: Session = Depends(get_db)):
        row = tenancy.get_scoped(db, Tool, tool_id, ctx)
        if row is None:
            raise HTTPException(status_code=404, detail="Not found.")
        return {"name": row.name}

    @t.post("/tools")
    def create_tool(ctx: tenancy.Context = Depends(tenancy.get_context), db: Session = Depends(get_db)):
        row = tenancy.stamp_new(ctx, Tool(id=uuid.uuid4(), name="new", description="d", url="https://x.test"))
        db.add(row)
        db.commit()
        return {"id": str(row.id)}

    app.include_router(t)

    maker = sessionmaker(bind=db.get_bind())

    def per_request_session():  # like production: every request gets its own session (the tenant guard binds to it)
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    return TestClient(app)


@pytest.fixture()
def client(db):
    return _app(db)


def _login(client, email, tenant="intime-it-services", password=PW):
    return client.post("/api/auth/login", json={"tenant": tenant, "email": email, "password": password})


def _headers(client, email, tenant="intime-it-services"):
    body = _login(client, email, tenant).json()
    return {"Authorization": f"Bearer {body['accessToken']}"}


def _tool(db, name, tenant_id, created_by=None):
    row = Tool(id=uuid.uuid4(), name=name, description="d", url="https://x.test", tenant_id=tenant_id, created_by_user_id=created_by)
    db.add(row)
    db.commit()
    return row


def _uid(db, email):
    return db.scalar(select(User.id).where(User.email == email))


# ---------- finding the tenant ----------

def test_the_tenant_is_found_by_slug_or_by_name_in_any_case(db):
    for typed in ("intime-it-services", "Intime IT Services", "  INTIME   it services ", "Intime-IT-Services"):
        assert svc.resolve_tenant(db, typed).id == A, typed
    for typed in ("", "   ", None, "nope", "intime"):
        assert svc.resolve_tenant(db, typed) is None, typed


def test_two_tenants_with_the_same_name_are_never_guessed(db):
    db.add_all([Tenant(id=uuid.uuid4(), name="Twin Co", slug="twin-1"), Tenant(id=uuid.uuid4(), name="twin co", slug="twin-2")])
    db.commit()
    assert svc.resolve_tenant(db, "Twin Co") is None
    assert svc.resolve_tenant(db, "twin-1").slug == "twin-1"  # the slug is unambiguous


# ---------- login ----------

def test_login_works_with_the_right_tenant(client):
    for tenant in ("intime-it-services", "Intime IT Services"):
        r = _login(client, "ann@x.com", tenant)
        assert r.status_code == 200
        user = r.json()["user"]
        assert user["tenant"]["slug"] == "intime-it-services" and user["tenant"]["name"] == "Intime IT Services"


def test_every_kind_of_login_failure_gives_the_same_answer(client):
    attempts = [
        _login(client, "ann@x.com", tenant="no-such-company"),  # unknown tenant
        _login(client, "ann@x.com", tenant="acme-corp"),  # a real tenant, but not this person's
        _login(client, "cat@x.com", tenant="onboarding-co"),  # tenant is onboarding
        _login(client, "dan@x.com", tenant="suspended-co"),  # tenant is suspended
        _login(client, "ann@x.com", password="wrong password"),
        _login(client, "ghost@x.com"),
    ]
    assert {r.status_code for r in attempts} == {401}
    assert {r.json()["detail"] for r in attempts} == {GENERIC}


def test_a_tenant_that_is_not_active_cannot_log_in_even_with_the_right_password(client):
    assert _login(client, "cat@x.com", "onboarding-co").status_code == 401
    assert _login(client, "dan@x.com", "suspended-co").status_code == 401


def test_the_tenant_field_is_required(client):
    r = client.post("/api/auth/login", json={"email": "ann@x.com", "password": PW})
    assert r.status_code == 422


# ---------- sessions end when the tenant stops being active ----------

def test_an_open_session_ends_when_the_tenant_is_suspended(client, db):
    body = _login(client, "ann@x.com").json()
    headers = {"Authorization": f"Bearer {body['accessToken']}"}
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    db.get(Tenant, A).status = "suspended"
    db.commit()
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/refresh", json={"refreshToken": body["refreshToken"]}).status_code == 401

    db.get(Tenant, A).status = "active"  # reactivated: the same session works again
    db.commit()
    assert client.get("/api/auth/me", headers=headers).status_code == 200


# ---------- sign-up ----------

def test_sign_up_joins_the_named_tenant_as_a_user_with_no_pages(client, db):
    r = client.post("/api/auth/register", json={"tenant": "Acme Corp", "name": "New", "email": "new@x.com", "password": PW})
    assert r.status_code == 201
    user = r.json()["user"]
    assert user["role"] == "user" and user["tenant"]["slug"] == "acme-corp" and user["pages"] == []
    assert db.scalar(select(User.tenant_id).where(User.email == "new@x.com")) == B


@pytest.mark.parametrize("tenant", ["no-such-company", "Onboarding Co", "suspended-co"])
def test_sign_up_into_an_unknown_or_inactive_tenant_is_refused_the_same_way(client, db, tenant):
    r = client.post("/api/auth/register", json={"tenant": tenant, "name": "New", "email": "new@x.com", "password": PW})
    assert r.status_code == 422
    assert r.json()["detail"] == "We could not create the account. Check the details and try again."
    assert db.scalar(select(User).where(User.email == "new@x.com")) is None


# ---------- /me and pages ----------

def test_an_admin_has_every_page(client):
    me = client.get("/api/auth/me", headers=_headers(client, "admin.a@x.com")).json()
    assert me["role"] == "admin" and me["pages"] == list(PAGE_KEYS)


def test_a_user_has_only_the_pages_an_admin_switched_on_in_sidebar_order(client, db):
    ann = _uid(db, "ann@x.com")
    for key in ("settings.billing_usage", "contacts.main", "dashboard.main", "developers.api_keys"):
        db.add(UserPageAccess(tenant_id=A, user_id=ann, sub_page_id=sub_page_id(key), level="edit"))
    db.commit()
    me = client.get("/api/auth/me", headers=_headers(client, "ann@x.com")).json()
    # sidebar order; the Admin-only Developers sub-page can never be given, even by a row that was written by hand
    assert me["pages"] == ["dashboard", "contacts", "settings"]
    assert me["access"] == {"settings.billing_usage": "edit", "contacts.main": "edit", "dashboard.main": "edit"}
    assert client.get("/api/auth/me", headers=_headers(client, "bob@x.com")).json()["pages"] == []


# ---------- require_page / require_admin ----------

def test_a_page_route_needs_a_login_and_the_page(client, db):
    assert client.get("/t/contacts-page").status_code == 401
    assert client.get("/t/contacts-page", headers=_headers(client, "ann@x.com")).status_code == 403
    db.add(UserPageAccess(tenant_id=A, user_id=_uid(db, "ann@x.com"), sub_page_id=sub_page_id("contacts.main"), level="edit"))
    db.commit()
    assert client.get("/t/contacts-page", headers=_headers(client, "ann@x.com")).json() == {"tenant": "intime-it-services"}
    assert client.get("/t/contacts-page", headers=_headers(client, "admin.a@x.com")).status_code == 200


def test_admin_only_routes_refuse_users(client):
    assert client.get("/t/admin-only", headers=_headers(client, "ann@x.com")).status_code == 403
    assert client.get("/t/admin-only", headers=_headers(client, "admin.a@x.com")).status_code == 200


# ---------- which records a person sees ----------

def test_records_are_scoped_by_tenant_and_for_users_by_assignment_or_creator(client, db):
    ann, bob = _uid(db, "ann@x.com"), _uid(db, "bob@x.com")
    made_by_ann = _tool(db, "ann-made", A, created_by=ann)
    shared_with_bob = _tool(db, "assigned-to-bob", A)
    _tool(db, "nobody-has-this", A)
    other_tenant = _tool(db, "acme-tool", B)
    db.add(ResourceAssignment(tenant_id=A, user_id=bob, resource_type="tool", resource_id=shared_with_bob.id))
    db.commit()

    admin_a, admin_b = _headers(client, "admin.a@x.com"), _headers(client, "admin.b@x.com", "acme-corp")
    assert client.get("/t/tools", headers=admin_a).json() == ["ann-made", "assigned-to-bob", "nobody-has-this"]
    assert client.get("/t/tools", headers=admin_b).json() == ["acme-tool"]
    assert client.get("/t/tools", headers=_headers(client, "ann@x.com")).json() == ["ann-made"]
    assert client.get("/t/tools", headers=_headers(client, "bob@x.com")).json() == ["assigned-to-bob"]

    # by id: a record that is not visible looks exactly like one that does not exist
    ann_h, bob_h = _headers(client, "ann@x.com"), _headers(client, "bob@x.com")
    assert client.get(f"/t/tools/{made_by_ann.id}", headers=ann_h).status_code == 200
    assert client.get(f"/t/tools/{made_by_ann.id}", headers=bob_h).status_code == 404  # not assigned to Bob
    assert client.get(f"/t/tools/{other_tenant.id}", headers=admin_a).status_code == 404  # another tenant, even for an Admin
    assert client.get(f"/t/tools/{uuid.uuid4()}", headers=admin_a).status_code == 404


def test_a_record_a_user_creates_is_stamped_and_visible_to_them_and_to_the_admin(client, db):
    r = client.post("/t/tools", headers=_headers(client, "ann@x.com"))
    row = db.get(Tool, uuid.UUID(r.json()["id"]))
    assert row.tenant_id == A and row.created_by_user_id == _uid(db, "ann@x.com")
    assert "new" in client.get("/t/tools", headers=_headers(client, "ann@x.com")).json()
    assert "new" in client.get("/t/tools", headers=_headers(client, "admin.a@x.com")).json()
    assert "new" not in client.get("/t/tools", headers=_headers(client, "bob@x.com")).json()
    assert "new" not in client.get("/t/tools", headers=_headers(client, "admin.b@x.com", "acme-corp")).json()


def test_child_tables_follow_their_parent_and_unlisted_tables_are_admin_only(db):
    ann = db.scalar(select(User).where(User.email == "ann@x.com"))
    admin = db.scalar(select(User).where(User.email == "admin.a@x.com"))
    access.visibility_clause(Call, admin)  # an Admin: just the tenant, any table
    access.visibility_clause(Call, ann)  # a child of agents: fine, it follows the agent
    with pytest.raises(ValueError):
        access.visibility_clause(ApiKey, ann)  # API keys are not assignable (deferred): a User never gets them
