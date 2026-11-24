"""The business-user agreement: accepted before the app can be used, withdrawable from the profile, asked again after a
withdrawal. Runs on in-memory SQLite (the auth tables plus user_consents), like test_auth."""

import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import DefaultClause, text, MetaData, create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.models.user import CONSENT_VERSION, AuthIdentity, RefreshToken, User, UserConsent  # noqa: E402
from app.models.access import Page, SubPage, UserPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services import consent as consent_service  # noqa: E402

SECRET = "x" * 48
CONSENT_BODY = {"organisationName": "Acme Pvt Ltd", "designation": "Director", "agree": True}


@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", SECRET)


def _session(tables):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in tables:  # SQLite can't take Postgres' `DEFAULT gen_random_uuid()`; the ORM supplies ids itself
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:  # keep the default (users.tenant_id needs it), minus Postgres' cast
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    session = sessionmaker(bind=engine)()
    session.add(Tenant(id=DEFAULT_TENANT_ID, name="Intime IT Services", slug="intime-it-services"))
    session.commit()
    return session


@pytest.fixture()
def db():
    with _session((Tenant.__table__, User.__table__, Page.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__, UserConsent.__table__)) as s:
        yield s


@pytest.fixture()
def db_without_consent_table():
    with _session((Tenant.__table__, User.__table__, Page.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__)) as s:
        yield s


def _client(db):
    app = FastAPI()
    app.include_router(auth_router.router)
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


@pytest.fixture()
def client(db):
    return _client(db)


def _register(client, email="ann@example.com", name="Ann"):
    """A User added to the tenant and signed in. There is no public sign-up (an Admin adds each person), so the account is
    created directly and then logged in through the real login route."""
    from app.services import auth as auth_service

    db = client.app.dependency_overrides[get_db]()
    auth_service.create_password_user(db, email=email, name=name, password="correct horse", tenant_id=DEFAULT_TENANT_ID)
    db.commit()
    r = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": email, "password": "correct horse"})
    assert r.status_code == 200, r.text
    return r.json()


def _auth(session_json):
    return {"Authorization": f"Bearer {session_json['accessToken']}"}


def _rows(db, user_email):
    uid = db.execute(select(User.id).where(User.email == user_email)).scalar_one()
    return db.execute(select(UserConsent).where(UserConsent.user_id == uid).order_by(UserConsent.created_at)).scalars().all()


# ---------- a new account has not agreed yet ----------

def test_new_account_has_not_accepted_yet(client):
    consent = _register(client)["user"]["consent"]
    assert consent == {
        "enabled": True, "accepted": False, "version": CONSENT_VERSION,
        "acceptedAt": None, "withdrawnAt": None, "organisationName": None, "designation": None,
        "coveredByOrganisation": False,
    }


def test_login_and_me_carry_the_consent_state(client):
    s = _register(client)
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).json()
    assert login["user"]["consent"]["accepted"] is False
    assert client.get("/api/auth/me", headers=_auth(s)).json()["consent"]["accepted"] is False


# ---------- accepting ----------

@pytest.mark.parametrize(
    "body",
    [
        {**CONSENT_BODY, "agree": False},
        {**CONSENT_BODY, "organisationName": "   "},
        {**CONSENT_BODY, "organisationName": "A"},
        {**CONSENT_BODY, "designation": ""},
        {**CONSENT_BODY, "designation": " x "},
    ],
)
def test_accepting_needs_the_box_ticked_and_both_fields(client, db, body):
    s = _register(client)
    r = client.post("/api/auth/consent", json=body, headers=_auth(s))
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)
    assert _rows(db, "ann@example.com") == []  # nothing recorded
    assert client.get("/api/auth/me", headers=_auth(s)).json()["consent"]["accepted"] is False


def test_accepting_records_the_agreement(client, db):
    s = _register(client)
    r = client.post(
        "/api/auth/consent", headers=_auth(s),
        json={"organisationName": "  Acme   Pvt  Ltd ", "designation": " Managing   Director", "agree": True},
    )
    assert r.status_code == 200
    consent = r.json()["consent"]
    assert consent["accepted"] is True and consent["acceptedAt"] and consent["withdrawnAt"] is None
    assert consent["organisationName"] == "Acme Pvt Ltd" and consent["designation"] == "Managing Director"  # tidied
    assert client.get("/api/auth/me", headers=_auth(s)).json()["consent"]["accepted"] is True

    (row,) = _rows(db, "ann@example.com")
    assert (row.action, row.version, row.email) == ("accepted", CONSENT_VERSION, "ann@example.com")
    assert row.organisation_name == "Acme Pvt Ltd" and row.designation == "Managing Director" and row.ip


def test_accepting_stays_accepted_across_logins(client):
    s = _register(client)
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).json()
    assert login["user"]["consent"]["accepted"] is True


# ---------- withdrawing ----------

def test_withdrawing_means_the_agreement_is_asked_for_again_at_login(client, db):
    s = _register(client)
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))

    r = client.post("/api/auth/consent/withdraw", headers=_auth(s))
    assert r.status_code == 200
    consent = r.json()["consent"]
    assert consent["accepted"] is False and consent["withdrawnAt"] and consent["acceptedAt"] is None
    # the last organisation and designation are kept, to pre-fill the form when they agree again
    assert consent["organisationName"] == "Acme Pvt Ltd" and consent["designation"] == "Director"

    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).json()
    assert login["user"]["consent"]["accepted"] is False  # -> the app shows the agreement again

    again = client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(login))
    assert again.json()["consent"]["accepted"] is True
    assert [r.action for r in _rows(db, "ann@example.com")] == ["accepted", "withdrawn", "accepted"]  # full history kept


def test_withdrawing_when_there_is_nothing_to_withdraw_records_nothing(client, db):
    s = _register(client)
    assert client.post("/api/auth/consent/withdraw", headers=_auth(s)).status_code == 200
    assert _rows(db, "ann@example.com") == []
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    client.post("/api/auth/consent/withdraw", headers=_auth(s))
    client.post("/api/auth/consent/withdraw", headers=_auth(s))  # a second one is a no-op
    assert [r.action for r in _rows(db, "ann@example.com")] == ["accepted", "withdrawn"]


# ---------- the agreement text changes ----------

def test_a_new_version_of_the_agreement_has_to_be_accepted_again(client, monkeypatch):
    s = _register(client)
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    assert client.get("/api/auth/me", headers=_auth(s)).json()["consent"]["accepted"] is True

    monkeypatch.setattr(consent_service, "CONSENT_VERSION", "2099-01-01")
    consent = client.get("/api/auth/me", headers=_auth(s)).json()["consent"]
    assert consent["accepted"] is False and consent["version"] == "2099-01-01"
    assert consent["organisationName"] == "Acme Pvt Ltd"  # still pre-filled

    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    assert client.get("/api/auth/me", headers=_auth(s)).json()["consent"]["accepted"] is True


# ---------- who can do it ----------

def test_consent_endpoints_need_a_login(client):
    assert client.post("/api/auth/consent", json=CONSENT_BODY).status_code == 401
    assert client.post("/api/auth/consent/withdraw").status_code == 401


def test_each_person_has_their_own_consent(client):
    ann = _register(client, "ann@example.com", "Ann")
    bob = _register(client, "bob@example.com", "Bob")
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(ann))
    assert client.get("/api/auth/me", headers=_auth(ann)).json()["consent"]["accepted"] is True
    assert client.get("/api/auth/me", headers=_auth(bob)).json()["consent"]["accepted"] is False
    client.post("/api/auth/consent/withdraw", headers=_auth(bob))  # Bob withdrawing nothing doesn't touch Ann
    assert client.get("/api/auth/me", headers=_auth(ann)).json()["consent"]["accepted"] is True


# ---------- the database update hasn't been applied yet ----------

def test_without_the_table_nobody_is_locked_out(db_without_consent_table):
    client = _client(db_without_consent_table)
    s = _register(client)  # sign-up and login keep working
    assert s["user"]["consent"]["enabled"] is False and s["user"]["consent"]["accepted"] is False
    assert client.get("/api/auth/me", headers=_auth(s)).json()["consent"]["enabled"] is False
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).status_code == 200


def test_without_the_table_saving_says_why(db_without_consent_table):
    client = _client(db_without_consent_table)
    s = _register(client)
    for call in (
        lambda: client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s)),
        lambda: client.post("/api/auth/consent/withdraw", headers=_auth(s)),
    ):
        r = call()
        assert r.status_code == 503 and "migration" in r.json()["detail"]
    assert client.get("/api/auth/me", headers=_auth(s)).status_code == 200  # the session is still healthy afterwards


# ---------- a User added by an Admin is covered by the organisation's acceptance ----------

def _admin(db, email="admin@example.com", tenant_id=DEFAULT_TENANT_ID, accept=True, active=True):
    from app.services import auth as auth_service

    admin = auth_service.create_password_user(db, email=email, name="Admin", password="correct horse", role="admin", tenant_id=tenant_id)
    admin.is_active = active
    if accept:
        consent_service.accept(db, admin, "Acme Pvt Ltd", "Director")
    db.commit()
    return admin


def _me(client, s):
    return client.get("/api/auth/me", headers=_auth(s)).json()["consent"]


def test_a_user_is_covered_once_an_admin_of_the_tenant_accepted(client, db):
    _admin(db)
    s = _register(client)
    consent = s["user"]["consent"]
    assert consent["accepted"] is True and consent["coveredByOrganisation"] is True
    assert consent["organisationName"] == "Acme Pvt Ltd" and consent["designation"] is None and consent["acceptedAt"]
    assert _rows(db, "ann@example.com") == []  # nothing is recorded in the User's name
    assert _me(client, s)["accepted"] is True
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).json()
    assert login["user"]["consent"]["accepted"] is True  # first sign-in: no form


def test_no_cover_while_no_admin_has_accepted(client, db):
    _admin(db, accept=False)
    s = _register(client)
    assert s["user"]["consent"]["accepted"] is False and s["user"]["consent"]["coveredByOrganisation"] is False


def test_an_admin_is_never_covered_by_another_admin(client, db):
    _admin(db, "a1@example.com", accept=True)
    second = _admin(db, "a2@example.com", accept=False)
    from app.services.consent import current_state

    assert current_state(db, second.id, second).accepted is False


def test_an_admin_in_another_tenant_does_not_cover(client, db):
    import uuid

    other = uuid.uuid4()
    db.add(Tenant(id=other, name="Other Co", slug="other-co"))
    db.commit()
    _admin(db, "other.admin@example.com", tenant_id=other)
    s = _register(client)  # a User of the default tenant
    assert s["user"]["consent"]["accepted"] is False


def test_an_inactive_admin_does_not_cover(client, db):
    _admin(db, active=False)
    assert _register(client)["user"]["consent"]["accepted"] is False


def test_the_cover_ends_when_the_admin_withdraws(client, db):
    admin = _admin(db)
    s = _register(client)
    assert _me(client, s)["accepted"] is True
    consent_service.withdraw(db, admin)
    db.commit()
    assert _me(client, s)["accepted"] is False  # the form is asked for again


def test_a_new_version_needs_the_admin_to_accept_again(client, db, monkeypatch):
    _admin(db)
    s = _register(client)
    assert _me(client, s)["accepted"] is True
    monkeypatch.setattr(consent_service, "CONSENT_VERSION", "2099-01-01")
    assert _me(client, s)["accepted"] is False


def test_a_covered_user_who_withdraws_must_sign_it_themselves(client, db):
    _admin(db)
    s = _register(client)
    r = client.post("/api/auth/consent/withdraw", headers=_auth(s))
    assert r.status_code == 200 and r.json()["consent"]["accepted"] is False and r.json()["consent"]["coveredByOrganisation"] is False
    assert [x.action for x in _rows(db, "ann@example.com")] == ["withdrawn"]
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).json()
    assert login["user"]["consent"]["accepted"] is False  # their own withdrawal wins over the cover
    again = client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(login))
    assert again.json()["consent"]["accepted"] is True and again.json()["consent"]["coveredByOrganisation"] is False


def test_a_user_can_still_sign_it_themselves_before_any_admin_has(client, db):
    s = _register(client)
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    _admin(db, accept=False)
    consent = _me(client, s)
    assert consent["accepted"] is True and consent["coveredByOrganisation"] is False and consent["designation"] == "Director"
