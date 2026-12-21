"""Login: passwords, access/refresh tokens, and one-account-per-email identity linking.

How a session works
  * `access` token  — a short-lived JWT (30 min by default) sent as `Authorization: Bearer ...`.
  * `refresh` token — a longer-lived JWT whose `jti` is a row in `refresh_tokens`. The app swaps it for a
    fresh pair shortly before/after the access token expires (rotation: every use revokes the old one).
    Presenting an already-used refresh token revokes the whole family — it means a copy leaked.

How accounts stay unique (this is what makes "Sign in with Google" land on the same account later)
  The email, lower-cased, is the identity of a person (`users.email`, unique). Password login looks the
  user up by it. A Google login calls `resolve_user_for_identity(...)`, which matches an existing
  (provider, subject) first, then falls back to the user with the same *verified* email and links to it —
  so email+password and Google with the same address are one account, not two.
"""

import base64
import hashlib
import hmac
import logging
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.tenant import TENANT_STATUS_ACTIVE, TENANT_STATUS_ONBOARDING, TENANT_STATUS_SUSPENDED, Tenant
from app.models.user import ROLE_ADMIN, ROLE_USER, ROLES, AuthIdentity, PasswordResetToken, RefreshToken, User
from app.services import audit
from app.services import firebase_auth

logger = logging.getLogger("auth")

ROLE_LABELS = {ROLE_ADMIN: "Admin", ROLE_USER: "User"}

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128  # scrypt cost grows with input; also stops absurd payloads
# A just-rotated refresh token presented again within this window is a benign race (two tabs refreshing at
# once), not theft: it is refused but does not burn the whole session.
REUSE_GRACE = timedelta(seconds=15)

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class AuthError(Exception):
    """A login-flow failure whose message is safe to show the user."""


# What a person is told when their password is right but their company cannot log in yet (or any more). Only someone who
# proves they know the password ever sees this, so nobody can probe which company names exist.
TENANT_NOT_ACTIVE_MESSAGES = {
    TENANT_STATUS_ONBOARDING: "Your organization is on verification. You can log in once it has been activated.",
    TENANT_STATUS_SUSPENDED: "Your organization is inactive. Please contact support.",
}


class TenantNotActive(AuthError):
    """The credentials are right but the company's status does not allow a login (on verification, or inactive)."""

    def __init__(self, status: str):
        self.status = status
        super().__init__(TENANT_NOT_ACTIVE_MESSAGES.get(status, "Your organization cannot log in right now."))


class SignupConflict(AuthError):
    """The company name, the email or the GSTIN is already registered (answered with 409)."""


GSTIN_TAKEN_MESSAGE = "This GSTIN is already registered. Please contact support."


class ConsentRequired(AuthError):
    """The person is a User of a company whose Admin has not accepted the agreement (answered with 403). A User never signs
    it; the Admin has to."""

    def __init__(self):
        from app.services.consent import CONSENT_REQUIRED_MESSAGE  # imported here: consent.py imports this module

        super().__init__(CONSENT_REQUIRED_MESSAGE)


def _user_may_use_app(db: Session, user: User) -> bool:
    """False for a User whose company's Admin has not accepted the current agreement (see app/services/consent.py)."""
    from app.services.consent import organisation_consent_ok  # imported here: consent.py imports this module

    return organisation_consent_ok(db, user)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    """Postgres hands back tz-aware datetimes; SQLite (tests) hands back naive UTC ones."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ---------- email / password ----------

def normalize_email(email: str) -> str:
    return email.strip().lower()


def is_valid_email(email: str) -> bool:
    return bool(_EMAIL_RE.match(email)) and len(email) <= 254


# A GSTIN is 15 characters: 2-digit state code, the 10-character PAN (5 letters, 4 digits, 1 letter), an entity digit or
# letter, the letter Z, and a check character. Only the FORMAT is checked here, never the check digit or the register.
_GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")


def normalize_gstin(gstin: str | None) -> str | None:
    """The GSTIN as stored: spaces removed, upper-case; None when nothing was given. Raises AuthError for a wrong format."""
    cleaned = "".join((gstin or "").split()).upper()
    if not cleaned:
        return None
    if not _GSTIN_RE.match(cleaned):
        raise AuthError("Enter a valid 15-character GSTIN, or leave it empty.")
    return cleaned


def check_password_strength(password: str) -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise AuthError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise AuthError(f"Password must be at most {MAX_PASSWORD_LENGTH} characters.")


# scrypt (stdlib) rather than a third-party hasher: memory-hard, no extra dependency to keep patched.
_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 1


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, maxmem=128 * 1024 * 1024, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = _scrypt(password, salt, _SCRYPT_N, _SCRYPT_R, _SCRYPT_P)
    b64 = lambda b: base64.b64encode(b).decode()  # noqa: E731
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${b64(salt)}${b64(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        scheme, n, r, p, salt_b64, digest_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(digest_b64)
        actual = _scrypt(password, base64.b64decode(salt_b64), int(n), int(r), int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


# Verified against when the email is unknown, so "no such user" costs the same time as "wrong password".
_DUMMY_HASH = hash_password("not-a-real-password")


def burn_password_check(password: str) -> None:
    verify_password(password, _DUMMY_HASH)


# ---------- tokens ----------

def _secret() -> str:
    secret = settings.jwt_secret
    if not secret or len(secret) < 32:
        # A weak/missing signing key would make every token forgeable, so refuse to issue any.
        raise HTTPException(status_code=503, detail="Login is not configured on the server (JWT_SECRET must be set, 32+ characters).")
    return secret


@dataclass
class TokenPair:
    access_token: str
    refresh_token: str
    expires_in: int  # access token lifetime, seconds
    refresh_id: uuid.UUID  # the refresh_tokens row backing refresh_token


def _encode(claims: dict) -> str:
    return jwt.encode(claims, _secret(), algorithm=settings.jwt_algorithm)


def _decode(token: str, expected_type: str) -> dict:
    try:
        claims = jwt.decode(token, _secret(), algorithms=[settings.jwt_algorithm], options={"require": ["exp", "sub", "typ"]})
    except jwt.ExpiredSignatureError:
        raise AuthError("Your session has expired. Please log in again.")
    except jwt.InvalidTokenError:
        raise AuthError("Invalid token.")
    if claims.get("typ") != expected_type:
        raise AuthError("Invalid token.")
    return claims


def issue_tokens(db: Session, user: User, *, family_id: uuid.UUID | None = None, request: Request | None = None) -> TokenPair:
    now = utcnow()
    access_ttl = timedelta(minutes=settings.access_token_minutes)
    refresh_exp = now + timedelta(days=settings.refresh_token_days)

    row = RefreshToken(
        id=uuid.uuid4(),
        user_id=user.id,
        family_id=family_id or uuid.uuid4(),
        expires_at=refresh_exp,
        user_agent=(request.headers.get("user-agent") or "")[:300] if request else None,
        ip=request.client.host if request and request.client else None,
    )
    db.add(row)
    db.flush()

    access = _encode({"sub": str(user.id), "typ": "access", "iat": now, "exp": now + access_ttl})
    refresh = _encode({"sub": str(user.id), "typ": "refresh", "jti": str(row.id), "fam": str(row.family_id), "iat": now, "exp": refresh_exp})
    return TokenPair(access_token=access, refresh_token=refresh, expires_in=int(access_ttl.total_seconds()), refresh_id=row.id)


def rotate_refresh_token(db: Session, refresh_token: str, request: Request | None = None) -> tuple[User, TokenPair]:
    """Exchange a refresh token for a new pair (the old one is revoked). Raises AuthError if unusable."""
    claims = _decode(refresh_token, "refresh")
    try:
        jti = uuid.UUID(claims["jti"])
    except (KeyError, ValueError):
        raise AuthError("Invalid token.")

    row = db.get(RefreshToken, jti)
    if row is None or str(row.user_id) != claims["sub"]:
        raise AuthError("Invalid token.")

    now = utcnow()
    if row.revoked_at is not None:
        if row.replaced_by is not None and now - _aware(row.revoked_at) > REUSE_GRACE:
            # An old token was replayed well after being rotated: assume it leaked, end the whole session.
            revoke_family(db, row.family_id)
            db.commit()
        raise AuthError("Your session has expired. Please log in again.")
    if _aware(row.expires_at) <= now:
        raise AuthError("Your session has expired. Please log in again.")

    user = db.get(User, row.user_id)
    if user is None or not user.is_active or not tenant_is_active(db.get(Tenant, user.tenant_id)):
        raise AuthError("Your session has expired. Please log in again.")
    if not _user_may_use_app(db, user):
        raise ConsentRequired()

    pair = issue_tokens(db, user, family_id=row.family_id, request=request)
    row.revoked_at = now
    row.replaced_by = pair.refresh_id
    return user, pair


def revoke_family(db: Session, family_id: uuid.UUID) -> None:
    db.execute(
        update(RefreshToken).where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None)).values(revoked_at=utcnow())
    )


def revoke_all_for_user(db: Session, user_id: uuid.UUID) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)).values(revoked_at=utcnow()))


def revoke_refresh_token(db: Session, refresh_token: str) -> User | None:
    """Logout. Quietly does nothing for a token that is already invalid — logging out must never fail. Returns the person who was
    signed out (for the audit log), or None when the token was not a live one."""
    try:
        claims = _decode(refresh_token, "refresh")
        row = db.get(RefreshToken, uuid.UUID(claims["jti"]))
    except (AuthError, KeyError, ValueError):
        return None
    if row is None:
        return None
    revoke_family(db, row.family_id)
    return db.get(User, row.user_id)


# ---------- self-service password reset ----------

RESET_TOKEN_GENERIC_ERROR = "This reset link is invalid or has expired. Please request a new one."


def _hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_password_reset_token(db: Session, user: User) -> str:
    """Issues a fresh one-time reset token for `user` and invalidates any still-open ones for them
    (an old, forwarded link stops working the moment a new one is requested). Returns the RAW token —
    it is never stored, only its hash is (app/models/user.py::PasswordResetToken); the caller emails
    it (app/services/email_service.py) and must not log or persist it anywhere else."""
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=utcnow())
    )
    raw = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_reset_token(raw),
            expires_at=utcnow() + timedelta(hours=settings.password_reset_token_hours),
        )
    )
    return raw


def consume_password_reset_token(db: Session, token: str) -> User:
    """Validates a reset token (exists, unused, unexpired) and marks it used in the same step — a
    token can only ever succeed once, even if two requests race. Raises AuthError (safe to show) for
    every kind of failure with the SAME message, so nobody can tell a wrong token from an expired or
    already-used one."""
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == _hash_reset_token(token)))
    now = utcnow()
    if row is None or row.used_at is not None or _aware(row.expires_at) <= now:
        raise AuthError(RESET_TOKEN_GENERIC_ERROR)
    user = db.get(User, row.user_id)
    if user is None or not user.is_active:
        raise AuthError(RESET_TOKEN_GENERIC_ERROR)
    row.used_at = now
    return user


# ---------- users ----------

def get_user_by_email(db: Session, email: str) -> User | None:
    """The account with this email, whichever company it belongs to: an email is unique across ALL companies, so this lookup must
    not be limited to the caller's own company (a session bound to a tenant would otherwise miss another company's account and
    the database would reject the insert instead)."""
    from app.tenant_guard import PLATFORM_WIDE

    return db.scalar(select(User).where(User.email == normalize_email(email)).execution_options(**PLATFORM_WIDE))


def _default_role_for_new_user() -> str:
    # An account added to a company is a plain User (the Admin adds people in Users & Access). The first account of a
    # company, an Admin, is made by company sign-up (register_company below), by hand (scripts/create_user.py) or by the
    # separate Super Admin application.
    return ROLE_USER


def create_password_user(
    db: Session, *, email: str, name: str, password: str | None, tenant_id: uuid.UUID, role: str | None = None
) -> User:
    """`tenant_id` is required: the database has no default tenant, so every account says which company it belongs to.
    `password=None` makes an account that cannot log in yet (company sign-up: the Super Admin sets the first password)."""
    email = normalize_email(email)
    if not is_valid_email(email):
        raise AuthError("Enter a valid email address.")
    if not name.strip():
        raise AuthError("Enter your name.")
    if password is not None:
        check_password_strength(password)
    if role is not None and role not in ROLES:
        raise AuthError(f"Unknown role '{role}'.")
    if get_user_by_email(db, email) is not None:
        raise AuthError("An account with this email already exists.")
    user = User(
        email=email,
        name=name.strip(),
        password_hash=hash_password(password) if password is not None else None,
        role=role or _default_role_for_new_user(),
        tenant_id=tenant_id,
    )
    db.add(user)
    db.flush()
    return user


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def resolve_tenant(db: Session, text: str | None) -> Tenant | None:
    """The tenant a person typed on the login or sign-up form: its slug, or its name (any case, spaces fine).
    "Intime IT Services" and "intime-it-services" both find the same tenant. Returns None if nothing, or more than
    one tenant, matches. The caller must still check the tenant is active."""
    wanted = " ".join((text or "").split()).lower()
    if not wanted:
        return None
    tenant = db.scalar(select(Tenant).where(Tenant.slug.in_({wanted, _slugify(wanted)})))
    if tenant is not None:
        return tenant
    by_name = db.scalars(select(Tenant).where(func.lower(Tenant.name) == wanted).limit(2)).all()
    return by_name[0] if len(by_name) == 1 else None


def tenant_is_active(tenant: Tenant | None) -> bool:
    """Only an `active` tenant can log in or use the API (`onboarding` and `suspended` cannot)."""
    return tenant is not None and tenant.status == TENANT_STATUS_ACTIVE


def requires_password_change(user: User) -> bool:
    """True for an Admin who has never completed a login: the Super Admin assigns their first password out of
    band (over email), so `last_login_at` is still NULL. The frontend gates the whole app behind a mandatory
    "change your password" screen until they set one of their own (change-password or reset-password), which
    clears this by setting `last_login_at`. Not enforced for a User: an Admin assigns their password directly
    today, so this would need its own product decision."""
    return user.role == ROLE_ADMIN and user.last_login_at is None


def _firebase_identity(db: Session, user_id: uuid.UUID) -> AuthIdentity | None:
    return db.scalar(select(AuthIdentity).where(AuthIdentity.user_id == user_id, AuthIdentity.provider == firebase_auth.FIREBASE_PROVIDER))


def _mirror_to_firebase(db: Session, user: User, password: str) -> None:
    """Best-effort: the first time this user's password is confirmed correct (a successful login with no
    Firebase identity yet), create a matching Firebase account and link it — this is the only point a
    plaintext password is ever available to mirror with, since the stored local hash cannot be reversed.
    Never raises: mirroring is a side effect of a login that already succeeded, not a gate on it."""
    try:
        result = firebase_auth.sign_up(user.email, password)
    except firebase_auth.FirebaseAuthError as e:
        logger.info("FIREBASE_MIRROR_SKIPPED user=%s code=%s", user.id, e.code)
        return
    except firebase_auth.FirebaseUnavailable as e:
        logger.warning("FIREBASE_MIRROR_UNAVAILABLE user=%s err=%s", user.id, e)
        return
    try:
        with db.begin_nested():
            db.add(
                AuthIdentity(
                    user_id=user.id, provider=firebase_auth.FIREBASE_PROVIDER, provider_subject=result["localId"],
                    email=user.email, last_used_at=utcnow(),
                )
            )
            db.flush()
    except IntegrityError:
        logger.info("FIREBASE_MIRROR_ALREADY_LINKED user=%s", user.id)


def sync_firebase_password(db: Session, user: User, current_password: str, new_password: str) -> None:
    """Best-effort: push a password CHANGE (the person proved they know the current one) into Firebase
    too, for an account already mirrored there. Never raises — the local password change has already been
    applied by the caller and must not be undone by a Firebase-side hiccup. Not called from the self-service
    reset-password or admin-set-password flows (no current password to prove there): see
    authenticate_password's fallback-to-local-hash branch for how a login still works afterward."""
    identity = _firebase_identity(db, user.id)
    if identity is None:
        return
    try:
        result = firebase_auth.sign_in_with_password(user.email, current_password)
        firebase_auth.update_password(result["idToken"], new_password)
        identity.last_used_at = utcnow()
    except (firebase_auth.FirebaseAuthError, firebase_auth.FirebaseUnavailable, KeyError) as e:
        logger.warning("FIREBASE_PASSWORD_SYNC_FAILED user=%s err=%s", user.id, e)


def authenticate_password(db: Session, email: str, password: str, tenant: str | None) -> User:
    """Return the user for a correct tenant + email + password, else raise the same generic error for every failure:
    unknown tenant, unknown email, an email that belongs to another tenant, a wrong password, a disabled account.
    Nobody can tell which part was wrong, or whether a tenant name exists.

    Credential check: an account already mirrored to Firebase (see _mirror_to_firebase) is verified there first;
    the local scrypt hash is kept as a fallback for that case too (never deleted) rather than deleted once
    migrated, so a Firebase outage, or a password that forgot-password/admin-set-password changed locally only
    (this backend holds no Firebase service-account key to force that change into Firebase without the OLD
    password), does not lock the person out. An account not yet mirrored is verified locally as before, and
    mirrored to Firebase the moment the password is confirmed correct.

    Only when the tenant, the email and the password are ALL right, and the company is not active (on verification, or
    inactive), is the reason given (`TenantNotActive`): that person already knows the company exists."""
    found = resolve_tenant(db, tenant)
    user = get_user_by_email(db, email)
    belongs = user is not None and user.password_hash and found is not None and user.tenant_id == found.id
    if not belongs:
        burn_password_check(password)
        raise AuthError("Invalid tenant, email or password.")

    identity = _firebase_identity(db, user.id)
    if identity is not None:
        try:
            firebase_auth.sign_in_with_password(email, password)
        except (firebase_auth.FirebaseAuthError, firebase_auth.FirebaseUnavailable) as e:
            if not verify_password(password, user.password_hash):
                raise AuthError("Invalid tenant, email or password.")
            logger.info("FIREBASE_LOGIN_FALLBACK_TO_LOCAL user=%s err=%s", user.id, e)
    else:
        if not verify_password(password, user.password_hash):
            raise AuthError("Invalid tenant, email or password.")

    if not user.is_active:
        raise AuthError("Invalid tenant, email or password.")
    if not tenant_is_active(found):
        raise TenantNotActive(found.status)
    if not _user_may_use_app(db, user):
        raise ConsentRequired()

    if identity is None:
        _mirror_to_firebase(db, user, password)

    return user


def register_company(db: Session, *, company_name: str, name: str, email: str, gstin: str | None = None) -> tuple[Tenant, User]:
    """Company sign-up: a new tenant in the `onboarding` state ("on verification") and its first account, an Admin, with NO
    password. Nobody can log in until the Super Admin sets the tenant to `active` and gives the Admin a password; the Admin
    then changes it in Settings > Profile. Raises SignupConflict if the company name, the email or the GSTIN is already
    registered, AuthError for anything else wrong. The caller commits (all or nothing)."""
    company = " ".join((company_name or "").split())
    if len(company) < 2:
        raise AuthError("Enter your company name.")
    slug = _slugify(company)
    if not slug:
        raise AuthError("Enter a company name with letters or numbers.")
    # Checked before anything is created, so a refused sign-up leaves nothing behind.
    email = normalize_email(email)
    if is_valid_email(email) and get_user_by_email(db, email) is not None:
        raise SignupConflict("An account with this email already exists.")
    taken = db.scalar(select(Tenant.id).where((Tenant.slug == slug) | (func.lower(Tenant.name) == company.lower())).limit(1))
    if taken is not None:
        raise SignupConflict("A company with this name is already registered. If it is yours, ask its Admin to add you.")
    gstin = normalize_gstin(gstin)
    if gstin is not None and db.scalar(select(Tenant.id).where(Tenant.gstin == gstin).limit(1)) is not None:
        raise SignupConflict(GSTIN_TAKEN_MESSAGE)
    tenant = Tenant(name=company, slug=slug, status=TENANT_STATUS_ONBOARDING, gstin=gstin)
    db.add(tenant)
    db.flush()
    user = create_password_user(db, email=email, name=name, password=None, role=ROLE_ADMIN, tenant_id=tenant.id)
    return tenant, user


def resolve_user_for_identity(
    db: Session,
    *,
    provider: str,
    subject: str,
    email: str,
    email_verified: bool,
    name: str | None = None,
    avatar_url: str | None = None,
    tenant_id: uuid.UUID | None = None,
) -> User:
    """Find or create the account for a provider login (the entry point for "Sign in with Google").

    Order matters:
      1. The (provider, subject) is already linked -> that user. Email changes at the provider don't matter.
      2. Otherwise the provider must vouch for the email (`email_verified`); an unverified email could be
         anyone's, and trusting it would let a stranger sign in to someone else's account.
      3. A user with that email already exists (e.g. signed up with a password) -> link to THAT account.
         This is the "same email = same account" rule.
      4. Otherwise create a new, password-less user in `tenant_id` (required: there is no default company).
    """
    email = normalize_email(email)

    identity = db.scalar(select(AuthIdentity).where(AuthIdentity.provider == provider, AuthIdentity.provider_subject == subject))
    if identity is not None:
        user = db.get(User, identity.user_id)
        if user is None or not user.is_active:
            raise AuthError("This account is disabled.")
        identity.last_used_at = utcnow()
        return user

    if not email_verified or not is_valid_email(email):
        raise AuthError("Your email address is not verified with this provider.")

    user = get_user_by_email(db, email)
    if user is not None:
        if not user.is_active:
            raise AuthError("This account is disabled.")
        if user.email_verified_at is None:
            # The password on this account was set by whoever registered the address, and nobody ever proved
            # they own it. Now the real owner has proven it via the provider, so that password can't be
            # trusted (it may have been planted in advance): drop it and end any session it opened.
            user.password_hash = None
            revoke_all_for_user(db, user.id)
            user.email_verified_at = utcnow()
        if not user.name and name:
            user.name = name
        if not user.avatar_url and avatar_url:
            user.avatar_url = avatar_url
    else:
        if tenant_id is None:
            raise AuthError("A new account needs a company to belong to.")
        user = User(
            email=email,
            name=(name or email.split("@")[0]).strip(),
            avatar_url=avatar_url,
            password_hash=None,
            role=_default_role_for_new_user(),
            tenant_id=tenant_id,
            email_verified_at=utcnow(),
        )
        db.add(user)
        db.flush()

    db.add(AuthIdentity(user_id=user.id, provider=provider, provider_subject=subject, email=email, last_used_at=utcnow()))
    db.flush()
    return user


def linked_providers(db: Session, user_id: uuid.UUID) -> list[str]:
    return sorted(db.scalars(select(AuthIdentity.provider).where(AuthIdentity.user_id == user_id)).all())


# ---------- request dependencies ----------

_bearer = HTTPBearer(auto_error=False)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status_code=401, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def _user_from_token(creds: HTTPAuthorizationCredentials | None, db: Session) -> User:
    """The logged-in user from the `Authorization: Bearer <access token>` header, or 401."""
    if creds is None:
        raise _unauthorized("Not authenticated.")
    try:
        claims = _decode(creds.credentials, "access")
        user = db.get(User, uuid.UUID(claims["sub"]))
    except (AuthError, ValueError) as e:
        raise _unauthorized(str(e) if isinstance(e, AuthError) else "Invalid token.")
    if user is None or not user.is_active or not tenant_is_active(db.get(Tenant, user.tenant_id)):
        raise _unauthorized("Not authenticated.")
    audit.note_actor(user)  # the audit log records who this request was from (app/services/audit.py)
    return user


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    """Dependency: the logged-in user, or 401. A User whose company's Admin has not accepted the agreement is refused here on
    EVERY request (403, code `consent_required`): one small check per request, none for an Admin."""
    user = _user_from_token(creds, db)
    if not _user_may_use_app(db, user):
        raise HTTPException(status_code=403, detail={"code": "consent_required", "message": ConsentRequired().args[0]})
    return user


def get_current_user_even_if_blocked(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    """Like get_current_user but without the agreement check. Only for GET /api/auth/me: the app reads it to learn WHY a User is
    waiting ("waiting for your Admin") and to show that screen instead of treating the person as signed out."""
    return _user_from_token(creds, db)


def require_roles(*allowed: str):
    """Dependency factory for role-restricted endpoints:  Depends(require_roles("admin"))."""

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(status_code=403, detail="You don't have permission to do that.")
        return user

    return dependency
