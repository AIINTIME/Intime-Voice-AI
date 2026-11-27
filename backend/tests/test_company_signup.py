"""Company sign-up, the "on verification" wait, and the Admin's first login.

  * sign-up asks for the company, the person and an optional GSTIN. There is NO password field
  * it creates a company (status `onboarding`, shown as "on verification") and its first account, an Admin, with no password
  * no tokens are issued; nobody can log in until the Super Admin sets the company `active` AND gives the Admin a password
  * the GSTIN is stored upper-case and is unique across companies (empty is allowed, many companies may omit it)
  * a right password on a company that is not active is told why; any other failure gives the same generic answer
  * the Admin's first login meets the consent form; a User the Admin adds does not (the Admin's acceptance covers them)
  * a refused sign-up leaves nothing behind; one address cannot flood the table

Runs on in-memory SQLite (the auth tables plus user_consents), like test_consent."""

import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import DefaultClause, MetaData, create_engine, func, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.models.access import Page, SubPage, UserPageAccess  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import TENANT_STATUS_ACTIVE, TENANT_STATUS_ONBOARDING, TENANT_STATUS_SUSPENDED, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User, UserConsent  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services import consent as consent_service  # noqa: E402
from app.services import login_limits, signup_limits  # noqa: E402

PW = "correct horse"
SIGNUP = {"companyName": "Acme Test Pvt Ltd", "name": "Asha Rao", "email": "Asha@Acme.example"}
GSTIN = "29ABCDE1234F1Z5"  # a well-formed GSTIN (format only)
CONSENT_BODY = {"organisationName": "Acme Test Pvt Ltd", "designation": "Director", "agree": True}


@pytest.fixture(autouse=True)
def _setup(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    monkeypatch.setattr(settings, "allow_signup", True)
    signup_limits.reset()
    login_limits.reset()
    yield
    signup_limits.reset()
    login_limits.reset()


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__, UserConsent.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    with sessionmaker(bind=engine)() as session:
        yield session


@pytest.fixture()
def client(db):
    app = FastAPI()
    app.include_router(auth_router.router)
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def _signup(client, **over):
    return client.post("/api/auth/register", json={**SIGNUP, **over})


def _login(client, tenant="acme-test-pvt-ltd", email="asha@acme.example", password=PW):
    return client.post("/api/auth/login", json={"tenant": tenant, "email": email, "password": password})


def _activate(db, slug="acme-test-pvt-ltd", status=TENANT_STATUS_ACTIVE):
    db.scalar(select(Tenant).where(Tenant.slug == slug)).status = status
    db.commit()


def _set_password(db, email="asha@acme.example", password=PW):
    """What the Super Admin application will do after verifying the company: give the Admin a first password."""
    db.scalar(select(User).where(User.email == email)).password_hash = svc.hash_password(password)
    db.commit()


def _counts(db):
    return db.scalar(select(func.count()).select_from(Tenant)), db.scalar(select(func.count()).select_from(User))


# ---------------------------------------------------------------- sign-up

def test_signup_creates_a_company_on_verification_and_its_first_admin(client, db):
    r = _signup(client)
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == TENANT_STATUS_ONBOARDING and body["company"] == "Acme Test Pvt Ltd" and body["message"] == "The team will contact you shortly."
    assert "accessToken" not in body and "refreshToken" not in body  # no session
    tenant = db.scalar(select(Tenant).where(Tenant.slug == "acme-test-pvt-ltd"))
    assert tenant.name == "Acme Test Pvt Ltd" and tenant.status == TENANT_STATUS_ONBOARDING
    admin = db.scalar(select(User).where(User.email == "asha@acme.example"))  # the email is stored lower-cased
    assert admin.role == "admin" and admin.tenant_id == tenant.id and admin.name == "Asha Rao" and admin.is_active
    assert admin.password_hash is None and tenant.gstin is None  # no password yet, and no GSTIN was given
    assert db.scalars(select(RefreshToken)).all() == []  # nothing was signed in


def test_signup_emails_the_new_admin_a_welcome_notice(client, monkeypatch):
    sent = []
    monkeypatch.setattr(auth_router.email_service, "send_admin_welcome_email", lambda **kw: sent.append(kw) or True)

    r = _signup(client)

    assert r.status_code == 201
    assert len(sent) == 1
    assert sent[0]["to_email"] == "asha@acme.example" and sent[0]["to_name"] == "Asha Rao" and sent[0]["company_name"] == "Acme Test Pvt Ltd"


def test_signup_always_makes_a_new_company_never_joins_an_existing_one(client, db):
    _signup(client)
    _activate(db)
    # a stranger signs up naming the same company: refused, and nobody is added to the existing company
    r = _signup(client, name="Mallory", email="mallory@evil.example")
    assert r.status_code == 409 and "already registered" in r.json()["detail"]
    assert db.scalar(select(User).where(User.email == "mallory@evil.example")) is None
    assert _counts(db) == (1, 1)


def test_a_role_or_company_id_in_the_request_is_ignored(client, db):
    r = client.post("/api/auth/register", json={**SIGNUP, "role": "user", "tenantId": "00000000-0000-0000-0000-000000000000", "status": "active"})
    assert r.status_code == 201
    tenant = db.scalar(select(Tenant))
    assert tenant.status == TENANT_STATUS_ONBOARDING  # a person cannot activate their own company
    assert db.scalar(select(User)).role == "admin"


@pytest.mark.parametrize(
    "over, status, text_part",
    [
        ({"companyName": "A"}, 422, None),
        ({"companyName": "   "}, 422, None),
        ({"companyName": "!!!"}, 422, "letters or numbers"),
        ({"name": ""}, 422, None),
        ({"email": "not-an-email"}, 422, "valid email"),
        ({"gstin": "123"}, 422, "GSTIN"),
        ({"gstin": "29ABCDE1234F1X5"}, 422, "GSTIN"),  # the 14th character must be Z
    ],
)
def test_a_bad_signup_is_refused_and_leaves_nothing_behind(client, db, over, status, text_part):
    r = _signup(client, **over)
    assert r.status_code == status
    if text_part:
        assert text_part in str(r.json()["detail"])
    assert _counts(db) == (0, 0)


def test_the_company_name_is_unique_in_any_case_and_spacing(client, db):
    assert _signup(client).status_code == 201
    for name in ("acme test pvt ltd", "  ACME   Test  Pvt  Ltd ", "Acme-Test-Pvt-Ltd"):
        r = _signup(client, companyName=name, email=f"x{len(name)}@other.example")
        assert r.status_code == 409, name
    assert _counts(db) == (1, 1)


def test_the_email_is_unique_across_companies_and_no_company_is_created_for_it(client, db):
    assert _signup(client).status_code == 201
    r = _signup(client, companyName="Other Company", email=" ASHA@acme.example ")
    assert r.status_code == 409 and "already exists" in r.json()["detail"]
    assert _counts(db) == (1, 1)  # no orphan company


def test_signup_can_be_switched_off(client, db, monkeypatch):
    monkeypatch.setattr(settings, "allow_signup", False)
    assert _signup(client).status_code == 403
    assert _counts(db) == (0, 0)


def test_one_address_cannot_flood_sign_ups(client, db):
    for i in range(5):
        assert _signup(client, companyName=f"Company {i} Ltd", email=f"a{i}@x.example").status_code == 201
    blocked = _signup(client, companyName="Company 6 Ltd", email="a6@x.example")
    assert blocked.status_code == 429 and "Too many" in blocked.json()["detail"]
    assert _counts(db) == (5, 5)  # the blocked one created nothing
    other = client.post("/api/auth/register", json={**SIGNUP, "companyName": "Company 7 Ltd", "email": "a7@x.example"}, headers={"x-forwarded-for": "203.0.113.9"})
    assert other.status_code == 201  # a different address is unaffected


# ---------------------------------------------------------------- the wait for the Super Admin

def test_nobody_can_log_in_while_the_company_is_on_verification_and_the_right_password_says_why(client, db):
    _signup(client)
    _set_password(db)  # the Super Admin has given the Admin a password, but has not activated the company yet
    r = _login(client)
    assert r.status_code == 403 and "on verification" in r.json()["detail"]
    assert "accessToken" not in r.json()
    assert db.scalars(select(RefreshToken)).all() == []
    # anything else wrong gives the same generic answer as for any unknown company: nothing leaks
    wrong = [_login(client, password="wrong password"), _login(client, email="ghost@acme.example"), _login(client, tenant="no-such-company")]
    assert {x.status_code for x in wrong} == {401}
    assert {x.json()["detail"] for x in wrong} == {"Invalid tenant, email or password."}


def test_once_the_super_admin_activates_the_company_the_admin_can_log_in(client, db):
    _signup(client)
    _set_password(db)
    assert _login(client).status_code == 403
    _activate(db)  # what the Super Admin application will do
    r = _login(client)
    assert r.status_code == 200
    user = r.json()["user"]
    assert user["role"] == "admin" and user["tenant"]["slug"] == "acme-test-pvt-ltd" and len(user["pages"]) == 15


def test_an_inactive_company_is_told_so_and_an_open_session_stops(client, db):
    _signup(client)
    _set_password(db)
    _activate(db)
    tokens = _login(client).json()
    headers = {"Authorization": f"Bearer {tokens['accessToken']}"}
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    _activate(db, status=TENANT_STATUS_SUSPENDED)
    r = _login(client)
    assert r.status_code == 403 and "inactive" in r.json()["detail"]
    assert client.get("/api/auth/me", headers=headers).status_code == 401  # the open session ends with it


# ---------------------------------------------------------------- the first login: the Admin signs the consent form

def test_the_admins_first_login_meets_the_consent_form_and_continues_after_accepting(client, db):
    _signup(client)
    _set_password(db)
    _activate(db)
    first = _login(client).json()
    consent = first["user"]["consent"]
    assert consent["enabled"] is True and consent["accepted"] is False and consent["coveredByOrganisation"] is False
    headers = {"Authorization": f"Bearer {first['accessToken']}"}
    done = client.post("/api/auth/consent", json=CONSENT_BODY, headers=headers)
    assert done.status_code == 200 and done.json()["consent"]["accepted"] is True
    again = _login(client).json()["user"]["consent"]
    assert again["accepted"] is True and again["organisationName"] == "Acme Test Pvt Ltd"  # no form the next time


def test_a_user_added_by_the_admin_is_not_shown_the_consent_form(client, db):
    _signup(client)
    _set_password(db)
    _activate(db)
    admin_tokens = _login(client).json()
    admin = db.scalar(select(User).where(User.role == "admin"))
    tenant_id = admin.tenant_id
    svc.create_password_user(db, email="ravi@acme.example", name="Ravi", password=PW, tenant_id=tenant_id)  # what Users & Access does
    db.commit()
    # before the Admin has signed the form nobody else in the company can log in (a User never signs it)
    before = _login(client, email="ravi@acme.example")
    assert before.status_code == 403 and "Admin has not accepted the agreement" in before.json()["detail"]
    # the Admin signs the form for the organisation
    client.post("/api/auth/consent", json=CONSENT_BODY, headers={"Authorization": f"Bearer {admin_tokens['accessToken']}"})
    after = _login(client, email="ravi@acme.example")
    assert after.status_code == 200
    consent = after.json()["user"]["consent"]
    assert consent["accepted"] is True and consent["coveredByOrganisation"] is True
    assert db.scalars(select(UserConsent).where(UserConsent.user_id == db.scalar(select(User.id).where(User.email == "ravi@acme.example")))).all() == []


def test_the_cover_never_crosses_companies(client, db):
    _signup(client)
    _set_password(db)
    _activate(db)
    admin_tokens = _login(client).json()
    client.post("/api/auth/consent", json=CONSENT_BODY, headers={"Authorization": f"Bearer {admin_tokens['accessToken']}"})
    _signup(client, companyName="Beta Works Ltd", name="Bala", email="bala@beta.example")
    _set_password(db, "bala@beta.example")
    _activate(db, "beta-works-ltd")
    beta_tenant = db.scalar(select(Tenant).where(Tenant.slug == "beta-works-ltd")).id
    svc.create_password_user(db, email="u@beta.example", name="U", password=PW, tenant_id=beta_tenant)
    db.commit()
    other = _login(client, tenant="beta-works-ltd", email="u@beta.example")
    assert other.status_code == 403  # Acme's Admin accepted for Acme only; Beta's Admin has not signed
    assert consent_service.current_state(db, db.scalar(select(User.id).where(User.email == "u@beta.example"))).accepted is False


# ---------------------------------------------------------------- no password at sign-up, and the GSTIN

def test_a_password_sent_at_sign_up_is_ignored_and_the_admin_cannot_log_in_without_one(client, db):
    assert _signup(client, password=PW).status_code == 201  # an old client that still sends one
    assert db.scalar(select(User)).password_hash is None
    _activate(db)  # even an active company: no password, no login, and the answer is the generic one
    r = _login(client)
    assert r.status_code == 401 and r.json()["detail"] == "Invalid tenant, email or password."


def test_the_admin_logs_in_with_the_password_the_super_admin_gave_then_changes_it(client, db):
    _signup(client)
    _set_password(db, password="temporary pass 1")
    _activate(db)
    first = _login(client, password="temporary pass 1")
    assert first.status_code == 200
    headers = {"Authorization": f"Bearer {first.json()['accessToken']}"}
    assert first.json()["user"]["hasPassword"] is True  # the Profile screen shows Change password
    changed = client.post("/api/auth/change-password", json={"currentPassword": "temporary pass 1", "newPassword": "my own new pass 2"}, headers=headers)
    assert changed.status_code == 200
    assert _login(client, password="temporary pass 1").status_code == 401
    assert _login(client, password="my own new pass 2").status_code == 200


def test_the_gstin_is_optional_and_stored_upper_case_without_spaces(client, db):
    assert _signup(client, gstin=" 29abcde 1234f1z5 ").status_code == 201
    assert db.scalar(select(Tenant.gstin)) == GSTIN
    # empty, blank or missing all mean "none", and any number of companies may have none
    assert _signup(client, companyName="Beta Works Ltd", email="b@beta.example", gstin="").status_code == 201
    assert _signup(client, companyName="Gamma Ltd", email="g@gamma.example", gstin="   ").status_code == 201
    assert _signup(client, companyName="Delta Ltd", email="d@delta.example").status_code == 201
    assert sorted(db.scalars(select(Tenant.gstin)).all(), key=lambda v: v or "") == [None, None, None, GSTIN]


def test_a_gstin_already_registered_is_refused_and_nothing_is_created(client, db):
    assert _signup(client, gstin=GSTIN).status_code == 201
    for given in (GSTIN, GSTIN.lower(), " 29ABCDE 1234F1Z5 "):
        r = _signup(client, companyName="Another Company Ltd", email="other@another.example", gstin=given)
        assert r.status_code == 409 and r.json()["detail"] == "This GSTIN is already registered. Please contact support."
    assert _counts(db) == (1, 1)  # no orphan company or account
    assert _signup(client, companyName="Another Company Ltd", email="other@another.example", gstin="27ABCDE1234F1Z8").status_code == 201


def test_the_database_itself_refuses_two_companies_with_the_same_gstin(db):
    from sqlalchemy.exc import IntegrityError

    db.add(Tenant(name="One", slug="one", status=TENANT_STATUS_ONBOARDING, gstin=GSTIN))
    db.add(Tenant(name="Two", slug="two", status=TENANT_STATUS_ONBOARDING, gstin=None))
    db.add(Tenant(name="Three", slug="three", status=TENANT_STATUS_ONBOARDING, gstin=None))  # empty is fine many times
    db.commit()
    db.add(Tenant(name="Four", slug="four", status=TENANT_STATUS_ONBOARDING, gstin=GSTIN))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
