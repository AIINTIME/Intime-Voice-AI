"""The business-user agreement.

Only an Admin signs it (on behalf of the organisation) and only an Admin withdraws it. A User of the company never signs and
never withdraws: a User is covered while an active Admin of the same company has the current version accepted. Without that
cover the company's Users cannot log in, refresh a session, or make any request, until an Admin accepts again.

Runs on in-memory SQLite (the auth tables plus user_consents), like test_auth."""

import os
import uuid

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import DefaultClause, text, MetaData, create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.models.user import CONSENT_VERSION, AuthIdentity, RefreshToken, User, UserConsent  # noqa: E402
from app.models.access import Page, SubPage, UserPageAccess  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services import auth as auth_service  # noqa: E402
from app.services import consent as consent_service  # noqa: E402

SECRET = "x" * 48
PW = "correct horse"
CONSENT_BODY = {"organisationName": "Acme Pvt Ltd", "designation": "Director", "agree": True}
REQUIRED = consent_service.CONSENT_REQUIRED_MESSAGE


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
    with _session((Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__, UserConsent.__table__)) as s:
        yield s


@pytest.fixture()
def db_without_consent_table():
    with _session((Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__)) as s:
        yield s


def _client(db):
    app = FastAPI()
    app.include_router(auth_router.router)

    @app.get("/t/ping")  # stands in for any business route: they all go through get_current_user
    def ping(user: User = Depends(auth_service.get_current_user)):
        return {"ok": True}

    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


@pytest.fixture()
def client(db):
    return _client(db)


def _make(client, email, role, tenant_id=DEFAULT_TENANT_ID):
    db = client.app.dependency_overrides[get_db]()
    user = auth_service.create_password_user(db, email=email, name=email.split("@")[0].title(), password=PW, role=role, tenant_id=tenant_id)
    db.commit()
    return user


def _login(client, email, tenant="intime-it-services"):
    return client.post("/api/auth/login", json={"tenant": tenant, "email": email, "password": PW})


def _register(client, email="ann@example.com", name="Ann"):
    """An Admin, created and signed in. (Only an Admin signs the agreement; Users are covered by it.)"""
    _make(client, email, "admin")
    r = _login(client, email)
    assert r.status_code == 200, r.text
    return r.json()


def _auth(session_json):
    return {"Authorization": f"Bearer {session_json['accessToken']}"}


def _rows(db, user_email):
    uid = db.execute(select(User.id).where(User.email == user_email)).scalar_one()
    return db.execute(select(UserConsent).where(UserConsent.user_id == uid).order_by(UserConsent.created_at)).scalars().all()


def _me(client, s):
    return client.get("/api/auth/me", headers=_auth(s)).json()["consent"]


# ---------- a new Admin has not agreed yet ----------

def test_new_admin_has_not_accepted_yet(client):
    consent = _register(client)["user"]["consent"]
    assert consent == {
        "enabled": True, "accepted": False, "version": CONSENT_VERSION,
        "acceptedAt": None, "withdrawnAt": None, "organisationName": None, "designation": None,
        "coveredByOrganisation": False, "waitingForAdmin": False,
    }


def test_login_and_me_carry_the_consent_state(client):
    s = _register(client)
    login = _login(client, "ann@example.com").json()
    assert login["user"]["consent"]["accepted"] is False
    assert _me(client, s)["accepted"] is False


# ---------- accepting (Admin) ----------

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
    assert _me(client, s)["accepted"] is False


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
    assert _me(client, s)["accepted"] is True

    (row,) = _rows(db, "ann@example.com")
    assert (row.action, row.version, row.email) == ("accepted", CONSENT_VERSION, "ann@example.com")
    assert row.organisation_name == "Acme Pvt Ltd" and row.designation == "Managing Director" and row.ip


def test_accepting_stays_accepted_across_logins(client):
    s = _register(client)
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    assert _login(client, "ann@example.com").json()["user"]["consent"]["accepted"] is True


# ---------- withdrawing (Admin) ----------

def test_withdrawing_means_the_admin_is_asked_again_at_login(client, db):
    s = _register(client)
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))

    r = client.post("/api/auth/consent/withdraw", headers=_auth(s))
    assert r.status_code == 200
    consent = r.json()["consent"]
    assert consent["accepted"] is False and consent["withdrawnAt"] and consent["acceptedAt"] is None
    # the last organisation and designation are kept, to pre-fill the form when they agree again
    assert consent["organisationName"] == "Acme Pvt Ltd" and consent["designation"] == "Director"

    login = _login(client, "ann@example.com").json()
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
    assert _me(client, s)["accepted"] is True

    monkeypatch.setattr(consent_service, "CONSENT_VERSION", "2099-01-01")
    consent = _me(client, s)
    assert consent["accepted"] is False and consent["version"] == "2099-01-01"
    assert consent["organisationName"] == "Acme Pvt Ltd"  # still pre-filled

    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s))
    assert _me(client, s)["accepted"] is True


# ---------- who can do it ----------

def test_consent_endpoints_need_a_login(client):
    assert client.post("/api/auth/consent", json=CONSENT_BODY).status_code == 401
    assert client.post("/api/auth/consent/withdraw").status_code == 401


def test_each_admin_has_their_own_consent(client):
    ann = _register(client, "ann@example.com", "Ann")
    bob = _register(client, "bob@example.com", "Bob")
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(ann))
    assert _me(client, ann)["accepted"] is True
    assert _me(client, bob)["accepted"] is False
    client.post("/api/auth/consent/withdraw", headers=_auth(bob))  # Bob withdrawing nothing doesn't touch Ann
    assert _me(client, ann)["accepted"] is True


def test_an_admin_is_never_refused_by_the_per_request_check(client):
    s = _register(client)  # has not accepted: the app asks them to, it does not refuse them
    assert client.get("/t/ping", headers=_auth(s)).status_code == 200


# ---------- the database update hasn't been applied yet ----------

def test_without_the_table_nobody_is_locked_out(db_without_consent_table):
    client = _client(db_without_consent_table)
    s = _register(client)  # login keeps working
    assert s["user"]["consent"]["enabled"] is False and s["user"]["consent"]["accepted"] is False
    assert _me(client, s)["enabled"] is False
    assert _login(client, "ann@example.com").status_code == 200
    # a User is not refused either: with no consent table nothing can be enforced
    _make(client, "ravi@example.com", "user")
    ravi = _login(client, "ravi@example.com")
    assert ravi.status_code == 200 and ravi.json()["user"]["consent"]["enabled"] is False
    assert client.get("/t/ping", headers=_auth(ravi.json())).status_code == 200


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


# ---------- a User is covered by the Admin's acceptance ----------

def _admin_accepts(client, email="admin@example.com"):
    _make(client, email, "admin")
    s = _login(client, email).json()
    assert client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(s)).status_code == 200
    return s


def test_a_user_is_covered_once_an_admin_of_the_company_accepted(client, db):
    _admin_accepts(client)
    _make(client, "ravi@example.com", "user")
    r = _login(client, "ravi@example.com")
    assert r.status_code == 200
    consent = r.json()["user"]["consent"]
    assert consent["accepted"] is True and consent["coveredByOrganisation"] is True and consent["waitingForAdmin"] is False
    assert consent["organisationName"] == "Acme Pvt Ltd" and consent["designation"] is None and consent["acceptedAt"]
    assert _rows(db, "ravi@example.com") == []  # nothing is recorded in the User's name
    assert client.get("/t/ping", headers=_auth(r.json())).status_code == 200


def test_a_user_cannot_log_in_while_no_admin_has_accepted(client):
    _make(client, "admin@example.com", "admin")  # never accepted
    _make(client, "ravi@example.com", "user")
    r = _login(client, "ravi@example.com")
    assert r.status_code == 403 and r.json()["detail"] == REQUIRED and "accessToken" not in r.json()
    # a wrong password is still the generic answer: the reason is only told to someone who knows the password
    wrong = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ravi@example.com", "password": "wrong wrong"})
    assert wrong.status_code == 401 and wrong.json()["detail"] == "Invalid tenant, email or password."


def test_an_admin_in_another_company_does_not_cover(client, db):
    other = uuid.uuid4()
    db.add(Tenant(id=other, name="Other Co", slug="other-co"))
    db.commit()
    _make(client, "other.admin@example.com", "admin", tenant_id=other)
    other_login = _login(client, "other.admin@example.com", tenant="other-co").json()
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(other_login))
    _make(client, "ravi@example.com", "user")  # a User of the default company
    assert _login(client, "ravi@example.com").status_code == 403


def test_an_inactive_admin_does_not_cover(client, db):
    _admin_accepts(client)
    admin = db.scalar(select(User).where(User.email == "admin@example.com"))
    admin.is_active = False
    db.commit()
    _make(client, "ravi@example.com", "user")
    assert _login(client, "ravi@example.com").status_code == 403


def test_when_the_admin_withdraws_every_request_of_the_user_is_refused_at_once(client):
    admin = _admin_accepts(client)
    _make(client, "ravi@example.com", "user")
    ravi = _login(client, "ravi@example.com").json()
    assert client.get("/t/ping", headers=_auth(ravi)).status_code == 200

    assert client.post("/api/auth/consent/withdraw", headers=_auth(admin)).status_code == 200  # the Admin withdraws

    # the same access token, no waiting: every request is refused, with a stable code the app understands
    r = client.get("/t/ping", headers=_auth(ravi))
    assert r.status_code == 403 and r.json()["detail"] == {"code": "consent_required", "message": REQUIRED}
    # the one page that explains why, and logout, still work
    me = client.get("/api/auth/me", headers=_auth(ravi))
    assert me.status_code == 200 and me.json()["consent"]["accepted"] is False and me.json()["consent"]["waitingForAdmin"] is True
    assert client.post("/api/auth/logout", json={"refreshToken": ravi["refreshToken"]}).status_code == 204
    # and a new login is refused too
    assert _login(client, "ravi@example.com").status_code == 403


def test_a_refresh_is_refused_while_consent_is_missing_and_works_again_after(client):
    admin = _admin_accepts(client)
    _make(client, "ravi@example.com", "user")
    ravi = _login(client, "ravi@example.com").json()
    client.post("/api/auth/consent/withdraw", headers=_auth(admin))
    r = client.post("/api/auth/refresh", json={"refreshToken": ravi["refreshToken"]})
    assert r.status_code == 403 and r.json()["detail"] == REQUIRED
    # the Admin accepts again: Ravi can log in and use the app again
    admin_again = _login(client, "admin@example.com").json()
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(admin_again))
    back = _login(client, "ravi@example.com")
    assert back.status_code == 200 and client.get("/t/ping", headers=_auth(back.json())).status_code == 200


def test_a_new_version_blocks_the_users_until_the_admin_accepts_it(client, monkeypatch):
    _admin_accepts(client)
    _make(client, "ravi@example.com", "user")
    ravi = _login(client, "ravi@example.com").json()
    monkeypatch.setattr(consent_service, "CONSENT_VERSION", "2099-01-01")
    assert client.get("/t/ping", headers=_auth(ravi)).status_code == 403
    admin = _login(client, "admin@example.com").json()
    assert admin["user"]["consent"]["accepted"] is False  # the Admin is asked, not refused
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(admin))
    assert client.get("/t/ping", headers=_auth(ravi)).status_code == 200


def test_a_user_cannot_accept_or_withdraw_the_agreement(client, db):
    _admin_accepts(client)
    _make(client, "ravi@example.com", "user")
    ravi = _login(client, "ravi@example.com").json()
    r = client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(ravi))
    assert r.status_code == 403 and "Only an Admin" in r.json()["detail"]
    r = client.post("/api/auth/consent/withdraw", headers=_auth(ravi))
    assert r.status_code == 403 and "Only an Admin" in r.json()["detail"]
    assert _rows(db, "ravi@example.com") == []
    assert client.get("/t/ping", headers=_auth(ravi)).status_code == 200  # and the Admin's consent is untouched


def test_a_users_old_personal_consent_rows_are_ignored(client, db):
    # rows written before the rule existed (a User who once signed or withdrew themselves) decide nothing any more
    _make(client, "admin@example.com", "admin")  # has not accepted
    ravi = _make(client, "ravi@example.com", "user")
    consent_service._record(db, ravi, "accepted", None, organisation_name="Old Co", designation="Old")  # noqa: SLF001
    db.commit()
    assert _login(client, "ravi@example.com").status_code == 403  # no Admin acceptance: an old personal one does not help
    admin = _login(client, "admin@example.com").json()
    client.post("/api/auth/consent", json=CONSENT_BODY, headers=_auth(admin))
    consent_service._record(db, ravi, "withdrawn", None)  # noqa: SLF001
    db.commit()
    assert _login(client, "ravi@example.com").status_code == 200  # an old personal withdrawal does not hurt
