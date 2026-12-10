"""Login: password hashing, token lifetimes + rotation, role bootstrap, and the "same email = same account"
rule for provider (Google) logins. Runs on in-memory SQLite — the three auth tables only, no real DB."""

import os
import uuid
from datetime import timedelta

import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import DefaultClause, text, MetaData, create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from app.config import settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.models.user import AuthIdentity, PasswordResetToken, RefreshToken, User  # noqa: E402
from app.models.access import Page, SubPage, UserPageAccess  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services import login_limits  # noqa: E402

SECRET = "x" * 48


@pytest.fixture(autouse=True)
def _secret(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", SECRET)
    login_limits.reset()
    yield
    login_limits.reset()


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    # SQLite can't take Postgres' `DEFAULT gen_random_uuid()` in DDL (the ORM supplies ids itself), so build
    # the three tables from copies with that server default removed.
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, AuthIdentity.__table__, RefreshToken.__table__, PasswordResetToken.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:  # keep the default (users.tenant_id needs it), minus Postgres' cast
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    with sessionmaker(bind=engine)() as session:
        session.add(Tenant(id=DEFAULT_TENANT_ID, name="Intime IT Services", slug="intime-it-services"))
        session.commit()
        yield session


@pytest.fixture()
def client(db):
    app = FastAPI()
    app.include_router(auth_router.router)
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def _register(client, email="Ann@Example.com", password="correct horse", name="Ann", role=None):
    """A signed-in person for the tests. There is no public sign-up (an Admin adds each person), so the account is created
    directly and then logged in through the real login route; the answer is the login response."""
    db = client.app.dependency_overrides[get_db]()
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email=email, name=name, password=password, role=role)
    db.commit()
    return client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": email, "password": password})


# ---------- passwords ----------

def test_password_hash_roundtrip_and_salting():
    a, b = svc.hash_password("hunter2hunter2"), svc.hash_password("hunter2hunter2")
    assert a != b  # per-hash salt
    assert svc.verify_password("hunter2hunter2", a)
    assert not svc.verify_password("hunter2hunter3", a)
    assert not svc.verify_password("x", None)  # Google-only account has no password
    assert not svc.verify_password("x", "garbage")


# ---------- accounts / login / roles ----------

def test_every_new_account_is_a_user_even_the_first(client):
    first = _register(client, "a@x.com").json()
    second = _register(client, "b@x.com").json()
    assert first["user"]["role"] == "user" and first["user"]["roleLabel"] == "User"
    assert second["user"]["role"] == "user" and second["user"]["roleLabel"] == "User"


def test_google_created_accounts_are_users_too(db):
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="owner@x.com", name="Owner", password="correct horse")
    g = svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="g-new", email="new@x.com", email_verified=True)
    assert g.role == "user"


def test_admin_is_only_set_explicitly_and_there_is_no_super_admin_role(db):
    admin = svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="admin@x.com", name="Admin", password="correct horse", role="admin")
    assert admin.role == "admin"
    with pytest.raises(svc.AuthError):  # the platform Super Admin is a separate application: not a role here
        svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="boss@x.com", name="Boss", password="correct horse", role="super_admin")


def test_email_is_case_insensitive_and_unique(client, db):
    assert _register(client, "Ann@Example.com").status_code == 200
    with pytest.raises(svc.AuthError, match="already exists"):
        svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email=" ann@example.COM ", name="Ann again", password="correct horse")
    ok = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ANN@example.com", "password": "correct horse"})
    assert ok.status_code == 200 and ok.json()["user"]["email"] == "ann@example.com"


def test_login_failures_are_generic(client):
    _register(client)
    wrong_pw = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "nope nope nope"})
    no_user = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ghost@example.com", "password": "nope nope nope"})
    assert wrong_pw.status_code == no_user.status_code == 401
    assert wrong_pw.json()["detail"] == no_user.json()["detail"]


def test_an_account_has_to_be_valid_and_belong_to_a_company(db):
    # (company sign-up itself is in test_company_signup.py)
    with pytest.raises(svc.AuthError):
        svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="not-an-email", name="A", password="correct horse")
    with pytest.raises(svc.AuthError):
        svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="a@x.com", name="A", password="short")


def test_inactive_user_cannot_log_in_or_refresh(client, db):
    tokens = _register(client).json()
    db.scalar(select(User)).is_active = False
    db.commit()
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refreshToken": tokens["refreshToken"]}).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tokens['accessToken']}"}).status_code == 401


# ---------- tokens ----------

def test_access_token_lasts_30_minutes_and_unlocks_me(client):
    body = _register(client).json()
    assert body["expiresIn"] == 30 * 60
    claims = jwt.decode(body["accessToken"], SECRET, algorithms=["HS256"])
    assert claims["exp"] - claims["iat"] == 30 * 60 and claims["typ"] == "access"
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['accessToken']}"})
    assert me.status_code == 200 and me.json()["email"] == "ann@example.com"


def test_me_rejects_missing_expired_and_wrong_type_tokens(client):
    body = _register(client).json()
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401
    # a refresh token must not work as an access token
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['refreshToken']}"}).status_code == 401
    uid = jwt.decode(body["accessToken"], SECRET, algorithms=["HS256"])["sub"]
    now = svc.utcnow()
    expired = jwt.encode({"sub": uid, "typ": "access", "iat": now - timedelta(hours=1), "exp": now - timedelta(minutes=31)}, SECRET)
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401
    forged = jwt.encode({"sub": uid, "typ": "access", "exp": now + timedelta(hours=1)}, "y" * 48)
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_no_secret_means_no_tokens(client, monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", None)
    assert _register(client).status_code == 503


def test_refresh_rotates_and_old_token_dies(client, monkeypatch):
    first = _register(client).json()
    second = client.post("/api/auth/refresh", json={"refreshToken": first["refreshToken"]})
    assert second.status_code == 200
    new = second.json()
    assert new["refreshToken"] != first["refreshToken"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {new['accessToken']}"}).status_code == 200
    # old token inside the grace window: refused, but the new session survives
    assert client.post("/api/auth/refresh", json={"refreshToken": first["refreshToken"]}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refreshToken": new["refreshToken"]}).status_code == 200


def test_replayed_old_refresh_token_revokes_the_family(client, db):
    first = _register(client).json()
    new = client.post("/api/auth/refresh", json={"refreshToken": first["refreshToken"]}).json()
    # pretend the rotation happened a while ago
    old = db.get(RefreshToken, uuid.UUID(jwt.decode(first["refreshToken"], SECRET, algorithms=["HS256"])["jti"]))
    old.revoked_at = svc.utcnow() - timedelta(minutes=5)
    db.commit()
    assert client.post("/api/auth/refresh", json={"refreshToken": first["refreshToken"]}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refreshToken": new["refreshToken"]}).status_code == 401  # theft => all dead


def test_expired_refresh_token_is_rejected(client, db):
    body = _register(client).json()
    row = db.scalar(select(RefreshToken))
    row.expires_at = svc.utcnow() - timedelta(seconds=1)
    db.commit()
    assert client.post("/api/auth/refresh", json={"refreshToken": body["refreshToken"]}).status_code == 401


def test_logout_revokes_refresh_token(client):
    body = _register(client).json()
    assert client.post("/api/auth/logout", json={"refreshToken": body["refreshToken"]}).status_code == 204
    assert client.post("/api/auth/refresh", json={"refreshToken": body["refreshToken"]}).status_code == 401
    assert client.post("/api/auth/logout", json={"refreshToken": "garbage"}).status_code == 204  # never errors


def test_change_password(client):
    body = _register(client).json()
    auth = {"Authorization": f"Bearer {body['accessToken']}"}
    bad = client.post("/api/auth/change-password", headers=auth, json={"currentPassword": "wrong wrong", "newPassword": "brand new pass"})
    assert bad.status_code == 400
    weak = client.post("/api/auth/change-password", headers=auth, json={"currentPassword": "correct horse", "newPassword": "short"})
    assert weak.status_code == 422
    ok = client.post("/api/auth/change-password", headers=auth, json={"currentPassword": "correct horse", "newPassword": "brand new pass"})
    assert ok.status_code == 200
    assert client.post("/api/auth/refresh", json={"refreshToken": body["refreshToken"]}).status_code == 401  # other devices out
    assert client.post("/api/auth/refresh", json={"refreshToken": ok.json()["refreshToken"]}).status_code == 200  # this one stays in
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "brand new pass"}).status_code == 200


# ---------- Firebase mirroring (app/services/firebase_auth.py) ----------
# Firebase is reached over plain REST with an API key; _no_real_firebase in conftest.py disables it by
# default (settings.firebase_api_key = None), so these tests stub the firebase_auth module's functions
# directly rather than relying on that off switch, to exercise the mirrored/fallback behaviour itself.

from app.services import firebase_auth  # noqa: E402


def test_login_mirrors_a_not_yet_linked_user_into_firebase_once(client, db, monkeypatch):
    calls = []
    monkeypatch.setattr(firebase_auth, "sign_up", lambda email, password: (calls.append((email, password)), {"localId": "fb-uid-1"})[1])
    _register(client)
    assert calls == [("ann@example.com", "correct horse")]
    identity = db.scalar(select(AuthIdentity).where(AuthIdentity.provider == "firebase"))
    assert identity is not None and identity.provider_subject == "fb-uid-1" and identity.email == "ann@example.com"

    # a second login must not try to mirror again — the user is already linked
    client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"})
    assert len(calls) == 1


def test_mirroring_failure_never_blocks_a_login_that_already_succeeded_locally(client, monkeypatch):
    def _boom(email, password):
        raise firebase_auth.FirebaseUnavailable("down")

    monkeypatch.setattr(firebase_auth, "sign_up", _boom)
    assert _register(client).status_code == 200


def test_login_is_verified_against_firebase_once_linked(client, db, monkeypatch):
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="m@x.com", name="M", password="correct horse")
    user = db.scalar(select(User).where(User.email == "m@x.com"))
    db.add(AuthIdentity(user_id=user.id, provider="firebase", provider_subject="fb-uid-2", email="m@x.com"))
    db.commit()

    monkeypatch.setattr(firebase_auth, "sign_in_with_password", lambda email, password: {"localId": "fb-uid-2", "idToken": "tok"})
    # Firebase accepts even though the LOCAL hash would not — proves Firebase, not the local hash, gates a linked account.
    ok = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "m@x.com", "password": "whatever firebase says is fine"})
    assert ok.status_code == 200


def test_login_falls_back_to_local_hash_when_firebase_rejects_or_is_unreachable(client, db, monkeypatch):
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="n@x.com", name="N", password="correct horse")
    user = db.scalar(select(User).where(User.email == "n@x.com"))
    db.add(AuthIdentity(user_id=user.id, provider="firebase", provider_subject="fb-uid-3", email="n@x.com"))
    db.commit()

    # Firebase explicitly rejects (e.g. a forgot-password flow changed the LOCAL hash only, since this
    # backend holds no Firebase service-account key to force that change into Firebase) — local still works.
    monkeypatch.setattr(firebase_auth, "sign_in_with_password", lambda email, password: (_ for _ in ()).throw(firebase_auth.FirebaseAuthError("INVALID_PASSWORD")))
    ok = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "n@x.com", "password": "correct horse"})
    assert ok.status_code == 200

    # and a wrong password is still refused, not silently accepted just because Firebase errored
    bad = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "n@x.com", "password": "nope nope nope"})
    assert bad.status_code == 401

    # Firebase unreachable (not a rejection) falls back the same way
    monkeypatch.setattr(firebase_auth, "sign_in_with_password", lambda email, password: (_ for _ in ()).throw(firebase_auth.FirebaseUnavailable("timeout")))
    ok2 = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "n@x.com", "password": "correct horse"})
    assert ok2.status_code == 200


def test_change_password_syncs_firebase_when_linked_but_never_blocks_on_failure(client, db, monkeypatch):
    body = _register(client).json()
    user = db.scalar(select(User).where(User.email == "ann@example.com"))
    db.add(AuthIdentity(user_id=user.id, provider="firebase", provider_subject="fb-uid-4", email="ann@example.com"))
    db.commit()

    sign_in_calls, update_calls = [], []
    monkeypatch.setattr(firebase_auth, "sign_in_with_password", lambda email, password: (sign_in_calls.append((email, password)), {"idToken": "tok"})[1])
    monkeypatch.setattr(firebase_auth, "update_password", lambda id_token, new_password: update_calls.append((id_token, new_password)))
    auth = {"Authorization": f"Bearer {body['accessToken']}"}
    ok = client.post("/api/auth/change-password", headers=auth, json={"currentPassword": "correct horse", "newPassword": "brand new pass"})
    assert ok.status_code == 200
    assert sign_in_calls == [("ann@example.com", "correct horse")]
    assert update_calls == [("tok", "brand new pass")]

    # a Firebase-side failure must not undo the (already-applied) local password change
    body2 = ok.json()
    monkeypatch.setattr(firebase_auth, "sign_in_with_password", lambda email, password: (_ for _ in ()).throw(firebase_auth.FirebaseUnavailable("down")))
    auth2 = {"Authorization": f"Bearer {body2['accessToken']}"}
    ok2 = client.post("/api/auth/change-password", headers=auth2, json={"currentPassword": "brand new pass", "newPassword": "another new pass"})
    assert ok2.status_code == 200


# ---------- forced password change for an Admin's first login ----------
# The Super Admin assigns an Admin's first password over email; there is no column for it, so "never
# completed a login" (last_login_at IS NULL) is reused as the signal. See services/auth.py::requires_password_change.


def test_admin_first_login_must_change_password(client, db):
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="admin@x.com", name="Admin", password="temp pass one", role="admin")
    db.commit()
    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "admin@x.com", "password": "temp pass one"})
    assert login.status_code == 200  # tokens are still issued: the gate is enforced by the frontend, not by refusing the login
    body = login.json()
    assert body["user"]["mustChangePassword"] is True
    assert body["user"]["lastLoginAt"] is None  # deferred, not set yet, so the gate stays up across refreshes/`/me`

    auth = {"Authorization": f"Bearer {body['accessToken']}"}
    me = client.get("/api/auth/me", headers=auth)
    assert me.status_code == 200 and me.json()["mustChangePassword"] is True

    changed = client.post(
        "/api/auth/change-password", headers=auth, json={"currentPassword": "temp pass one", "newPassword": "a chosen password"}
    )
    assert changed.status_code == 200
    assert changed.json()["user"]["mustChangePassword"] is False
    assert changed.json()["user"]["lastLoginAt"] is not None

    # the gate stays down from here on
    again = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "admin@x.com", "password": "a chosen password"})
    assert again.status_code == 200 and again.json()["user"]["mustChangePassword"] is False


def test_a_user_is_never_asked_to_change_password_on_first_login(client):
    # default role is "user" — the gate is Admin-only
    body = _register(client).json()
    assert body["user"]["mustChangePassword"] is False
    assert body["user"]["lastLoginAt"] is not None


def test_admin_can_clear_the_first_login_gate_via_forgot_password_instead(client, db, monkeypatch):
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="admin@x.com", name="Admin", password="temp pass one", role="admin")
    db.commit()
    captured = {}
    monkeypatch.setattr(auth_router.email_service, "send_password_reset_email", lambda **kw: captured.update(kw) or True)
    client.post("/api/auth/forgot-password", json={"email": "admin@x.com"})

    reset = client.post("/api/auth/reset-password", json={"token": captured["token"], "newPassword": "a chosen password"})
    assert reset.status_code == 200
    assert reset.json()["user"]["mustChangePassword"] is False
    assert reset.json()["user"]["lastLoginAt"] is not None

    login = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "admin@x.com", "password": "a chosen password"})
    assert login.status_code == 200 and login.json()["user"]["mustChangePassword"] is False


def test_update_profile_name(client):
    body = _register(client).json()
    r = client.patch("/api/auth/me", headers={"Authorization": f"Bearer {body['accessToken']}"}, json={"name": "  Ann B  "})
    assert r.status_code == 200 and r.json()["name"] == "Ann B"


# ---------- same email = same account (Google later) ----------

def test_google_login_with_same_email_lands_on_the_password_account(client, db):
    body = _register(client, "ann@example.com").json()
    user = svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="g-123", email="Ann@Example.com", email_verified=True, name="Ann G")
    db.commit()
    assert str(user.id) == body["user"]["id"]
    assert db.scalar(select(User.id).where(User.email == "ann@example.com")) == user.id
    assert len(db.scalars(select(User)).all()) == 1  # no second account
    assert svc.linked_providers(db, user.id) == ["google"]
    # and the next Google login (even if Google's email changed) still finds it by subject
    again = svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="g-123", email="new@elsewhere.com", email_verified=True)
    assert again.id == user.id


def test_a_password_cannot_be_planted_on_a_google_only_account(client, db):
    g = svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="g-9", email="bob@x.com", email_verified=True, name="Bob")
    db.commit()
    assert g.password_hash is None and g.email_verified_at is not None
    with pytest.raises(svc.AuthError, match="already exists"):  # can't plant a password on a Google-only account
        svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="bob@x.com", name="Bob", password="correct horse")
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "bob@x.com", "password": "anything goes"}).status_code == 401


def test_unverified_provider_email_is_never_trusted(db):
    svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="victim@x.com", name="V", password="correct horse")
    db.commit()
    with pytest.raises(svc.AuthError):
        svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="evil", email="victim@x.com", email_verified=False)
    assert db.scalars(select(AuthIdentity)).all() == []


def test_provider_login_defuses_a_preplanted_password(client, db):
    # A password account exists for the victim's email with a password someone else knows (email never verified)...
    planted = _register(client, "victim@x.com", password="attacker knows this").json()
    # ...the real owner then signs in with Google and lands on that account, which must no longer accept it.
    svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="real-owner", email="victim@x.com", email_verified=True)
    db.commit()
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "victim@x.com", "password": "attacker knows this"}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refreshToken": planted["refreshToken"]}).status_code == 401


def test_one_google_account_cannot_attach_to_two_users(db):
    svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="g-1", email="a@x.com", email_verified=True)
    other = svc.create_password_user(db, tenant_id=DEFAULT_TENANT_ID, email="b@x.com", name="B", password="correct horse")
    db.commit()
    # g-1 is already linked to a@x.com, so it resolves there even if it now claims b@x.com
    user = svc.resolve_user_for_identity(db, tenant_id=DEFAULT_TENANT_ID, provider="google", subject="g-1", email="b@x.com", email_verified=True)
    assert user.email == "a@x.com" and user.id != other.id


# ---------- login brute-force protection (dev_related_docs/security-checklist.md §1.2) ----------


def test_login_is_rate_limited_after_repeated_failures(client):
    _register(client)
    for _ in range(login_limits.EMAIL_LIMIT[0]):
        client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "wrong"})
    blocked = client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "wrong"})
    assert blocked.status_code == 429
    # even the right password is refused once the account is paused
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).status_code == 429


def test_a_correct_login_clears_that_accounts_failure_count(client):
    _register(client)
    for _ in range(login_limits.EMAIL_LIMIT[0] - 1):
        client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "wrong"})
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).status_code == 200
    # the slate is clean again — one more wrong guess doesn't trip the limit it would have without the reset
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "wrong"}).status_code == 401


# ---------- self-service password reset — Admin only (dev_related_docs/security-checklist.md) ----------
# Self-service reset is restricted to Admins by business rule: a User's password is reset by their
# own Admin (POST /api/users/{id}/password), never by the User themselves.


def test_forgot_password_answers_the_same_whether_or_not_the_email_exists(client, monkeypatch):
    _register(client, role="admin")
    sent = []
    monkeypatch.setattr(auth_router.email_service, "send_password_reset_email", lambda **kw: sent.append(kw) or True)

    real = client.post("/api/auth/forgot-password", json={"email": "ann@example.com"})
    ghost = client.post("/api/auth/forgot-password", json={"email": "ghost@example.com"})

    assert real.status_code == ghost.status_code == 202
    assert real.json() == ghost.json()
    assert len(sent) == 1 and sent[0]["to_email"] == "ann@example.com"  # only the real account actually got one


def test_forgot_password_does_nothing_for_a_plain_user(client, monkeypatch):
    _register(client)  # default role: user
    sent = []
    monkeypatch.setattr(auth_router.email_service, "send_password_reset_email", lambda **kw: sent.append(kw) or True)

    r = client.post("/api/auth/forgot-password", json={"email": "ann@example.com"})

    assert r.status_code == 202
    assert r.json()["message"] == auth_router.FORGOT_PASSWORD_GENERIC_MESSAGE  # same answer as any other email
    assert sent == []  # no email, no token — an Admin has to reset this account's password instead


def test_reset_password_token_works_once_and_signs_out_every_other_session(client, monkeypatch):
    tokens = _register(client, role="admin").json()
    captured = {}
    monkeypatch.setattr(auth_router.email_service, "send_password_reset_email", lambda **kw: captured.update(kw) or True)
    client.post("/api/auth/forgot-password", json={"email": "ann@example.com"})
    token = captured["token"]

    reset = client.post("/api/auth/reset-password", json={"token": token, "newPassword": "a brand new pass"})
    assert reset.status_code == 200

    assert client.post("/api/auth/refresh", json={"refreshToken": tokens["refreshToken"]}).status_code == 401  # the old session is dead
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "correct horse"}).status_code == 401
    assert client.post("/api/auth/login", json={"tenant": "intime-it-services", "email": "ann@example.com", "password": "a brand new pass"}).status_code == 200
    assert client.post("/api/auth/reset-password", json={"token": token, "newPassword": "yet another pass"}).status_code == 400  # can't be replayed


def test_reset_password_refuses_a_bad_token(client):
    assert client.post("/api/auth/reset-password", json={"token": "not-a-real-token", "newPassword": "a brand new pass"}).status_code == 400


def test_reset_password_checks_strength_before_touching_the_token(client, monkeypatch):
    _register(client, role="admin")
    captured = {}
    monkeypatch.setattr(auth_router.email_service, "send_password_reset_email", lambda **kw: captured.update(kw) or True)
    client.post("/api/auth/forgot-password", json={"email": "ann@example.com"})
    token = captured["token"]

    assert client.post("/api/auth/reset-password", json={"token": token, "newPassword": "short"}).status_code == 422
    # a weak-password attempt must not burn the token — it's still good right after
    assert client.post("/api/auth/reset-password", json={"token": token, "newPassword": "a brand new pass"}).status_code == 200
