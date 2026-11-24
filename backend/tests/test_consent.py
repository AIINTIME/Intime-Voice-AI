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
    monkeypatch.setattr(settings, "allow_signup", True)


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
    r = client.post("/api/auth/register", json={"tenant": "intime-it-services", "name": name, "email": email, "password": "correct horse"})
    assert r.status_code == 201, r.text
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
