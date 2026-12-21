"""Login API: company sign-up, log in, refresh, log out, and the logged-in user's own profile.

Everyone belongs to a tenant (a company). Login takes the tenant's name; the account must belong to that tenant and the
tenant must be active. Sign-up is for a COMPANY: it creates the tenant (status `onboarding`, shown as "On verification")
and its first account, an Admin; nobody can log in until the Super Admin sets the tenant to `active`. Every other person
is added by that Admin (POST /api/users, app/routers/users.py) as a User with no pages until the Admin gives them some.
The tenant-aware helpers for the rest of the API (`get_context`, `require_page`, ...) are in app/services/tenancy.py."""

import logging

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.config import settings
from app.models.catalogue import CAP_ITEM_KEYS
from app.models.tenant import Tenant
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    ConsentRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UserOut,
    user_out,
)
from app.services import audit
from app.services import auth as auth_service
from app.services import consent as consent_service
from app.services import email_service
from app.services import login_limits, signup_limits, tenant_folders
from app.services import access as access_service
from app.services.auth import AuthError, ConsentRequired, SignupConflict, TenantNotActive, get_current_user, get_current_user_even_if_blocked
from app.services.consent import ConsentNotAllowed, ConsentStorageMissing

router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger("auth")


def _audit_login_refusal(db: Session, action: str, outcome: str, reason: str, tenant_text: str | None, email: str) -> None:
    """One audit row for a sign-in that did not succeed. It goes in the company's own log only when the email really is an account of
    the company that was typed (a person attacking a real account); anything else goes to the log with no company. The attempted email
    and company name are kept in `details` (a security record, DPDP: needed to see a guessing attack). Never raises."""
    tenant_id = None
    try:
        found = auth_service.resolve_tenant(db, tenant_text)
        account = auth_service.get_user_by_email(db, email)
        if found is not None and account is not None and account.tenant_id == found.id:
            tenant_id = found.id
    except Exception:
        logger.exception("AUDIT_LOGIN_LOOKUP_FAILED")
    audit.record_separately(
        action, tenant_id=tenant_id, outcome=outcome, reason=reason,
        details={"email": email[:320], "company": (tenant_text or "")[:120]},
    )


def _user(db: Session, user: User) -> UserOut:
    """The person as the app sees them: profile, linked logins, and where they stand on the business-user agreement."""
    # The company's caps and levels are read once and shared by the three values below.
    all_caps = access_service.company_caps(db, user.tenant_id)
    company = access_service.company_levels(db, user.tenant_id, caps=all_caps)
    levels = access_service.access_for(db, user, company=company)
    return user_out(
        user,
        auth_service.linked_providers(db, user.id),
        consent_service.current_state(db, user.id, user),
        tenant=db.get(Tenant, user.tenant_id),
        pages=access_service.pages_from(levels),
        access=levels,
        company_access=company,
        company_caps=[key for key in all_caps if key in CAP_ITEM_KEYS],
    )


def _response(db: Session, user: User, pair: auth_service.TokenPair) -> AuthResponse:
    return AuthResponse(
        access_token=pair.access_token,
        refresh_token=pair.refresh_token,
        expires_in=pair.expires_in,
        user=_user(db, user),
    )


def _client_ip(request: Request) -> str:
    # nginx terminates TLS in front of the backend; the real client is the first X-Forwarded-For hop.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/register", response_model=RegisterResponse, status_code=201)
def register(body: RegisterRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    """Company sign-up. Creates the tenant as `onboarding` ("on verification") and its first Admin, who has no password
    yet — a separate application (the Super Admin) activates the tenant and delivers that password, outside this
    codebase. Issues no tokens. The welcome email sent below is unrelated to that password delivery."""
    if not settings.allow_signup:
        raise HTTPException(status_code=403, detail="Sign-up is disabled.")
    blocked = signup_limits.check_and_record(_client_ip(request))
    if blocked:
        raise HTTPException(status_code=429, detail=blocked)
    try:
        tenant, admin = auth_service.register_company(
            db, company_name=body.company_name, name=body.name, email=body.email, gstin=body.gstin
        )
        audit.record(
            db, "tenant.signed_up", tenant_id=tenant.id, user=admin, entity_type="company", entity_id=tenant.id,
            details={"companyName": tenant.name, "status": tenant.status},
        )
        db.commit()
    except SignupConflict as e:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(e))
    except AuthError as e:
        db.rollback()
        raise HTTPException(status_code=422, detail=str(e))
    except IntegrityError:  # two sign-ups with the same name or email at the same moment
        db.rollback()
        raise HTTPException(status_code=409, detail="This company name, email or GSTIN is already registered.")
    # Best-effort too: the tenant's ticket attachment folders in S3. The reconciler task would create them within minutes anyway.
    # Run after the response is sent, so a slow S3 never delays sign-up.
    background.add_task(tenant_folders.ensure_for_tenant, tenant.id)
    # Best-effort, same reasoning as create_member's new-account email: the tenant is already committed, a
    # flaky email provider must not undo it.
    email_service.send_admin_welcome_email(to_email=admin.email, to_name=admin.name, company_name=tenant.name)
    return RegisterResponse(status=tenant.status, company=tenant.name, message="The team will contact you shortly.")


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = auth_service.normalize_email(body.email)
    ip = _client_ip(request)
    blocked = login_limits.check_allowed(email, ip)
    if blocked:
        raise HTTPException(status_code=429, detail=blocked)
    try:
        user = auth_service.authenticate_password(db, body.email, body.password, body.tenant)
    except (TenantNotActive, ConsentRequired) as e:  # right credentials, but the company cannot be used yet: say why
        _audit_login_refusal(db, "auth.login_refused", "refused", "tenant_not_active" if isinstance(e, TenantNotActive) else "consent_required", body.tenant, email)
        raise HTTPException(status_code=403, detail=str(e))
    except AuthError as e:
        login_limits.record_failure(email, ip)
        _audit_login_refusal(db, "auth.login_failed", "failure", "invalid_credentials", body.tenant, email)
        raise HTTPException(status_code=401, detail=str(e))
    login_limits.record_success(email)
    # An Admin logging in for the first time keeps last_login_at NULL (left for requires_password_change to
    # see) until they set their own password below — a temp password assigned by the Super Admin never counts.
    if not auth_service.requires_password_change(user):
        user.last_login_at = auth_service.utcnow()
    pair = auth_service.issue_tokens(db, user, request=request)
    audit.record(db, "auth.login", user=user, entity_type="user", entity_id=user.id)
    db.commit()
    return _response(db, user, pair)


@router.post("/refresh", response_model=AuthResponse)
def refresh(body: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    try:
        user, pair = auth_service.rotate_refresh_token(db, body.refresh_token, request=request)
    except ConsentRequired as e:
        raise HTTPException(status_code=403, detail=str(e))
    except AuthError as e:
        raise HTTPException(status_code=401, detail=str(e))
    db.commit()
    return _response(db, user, pair)


@router.post("/logout", status_code=204)
def logout(body: RefreshRequest, db: Session = Depends(get_db)):
    owner = auth_service.revoke_refresh_token(db, body.refresh_token)
    if owner is not None:
        audit.record(db, "auth.logout", user=owner, entity_type="user", entity_id=owner.id)
    db.commit()
    return Response(status_code=204)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user_even_if_blocked), db: Session = Depends(get_db)):
    return _user(db, user)


@router.patch("/me", response_model=UserOut)
def update_me(body: UpdateProfileRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Enter your name.")
    user.name = name
    db.commit()
    return _user(db, user)


@router.post("/change-password", response_model=AuthResponse)
def change_password(body: ChangePasswordRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Sets a new password and signs every other device out; the caller gets a fresh pair so this one stays in."""
    if not auth_service.verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    try:
        auth_service.check_password_strength(body.new_password)
    except AuthError as e:
        raise HTTPException(status_code=422, detail=str(e))
    auth_service.sync_firebase_password(db, user, body.current_password, body.new_password)
    user.password_hash = auth_service.hash_password(body.new_password)
    if user.last_login_at is None:  # closes a first-time Admin's forced password-change gate (see requires_password_change)
        user.last_login_at = auth_service.utcnow()
    auth_service.revoke_all_for_user(db, user.id)
    pair = auth_service.issue_tokens(db, user, request=request)
    audit.record(db, "auth.password_changed", user=user, entity_type="user", entity_id=user.id, details={"otherSessionsSignedOut": True})
    db.commit()
    return _response(db, user, pair)


FORGOT_PASSWORD_GENERIC_MESSAGE = "If an account exists for that email, a password reset link has been sent."


@router.post("/forgot-password", status_code=202)
def forgot_password(body: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    """Self-service reset is Admin-only by design: a User's password is reset by their Admin
    (`POST /api/users/{id}/password`), not by themselves. Always answers the same way regardless of
    whether the email belongs to an account, whether that account is an Admin, whether it has a
    password to reset (a Google-only account doesn't), or whether the email actually sent — the whole
    point of self-service reset is that none of that is discoverable from the response."""
    ip = _client_ip(request)
    blocked = login_limits.check_forgot_password_allowed(ip)
    if not blocked:
        login_limits.record_forgot_password_attempt(ip)
        user = auth_service.get_user_by_email(db, body.email)
        if user is not None and user.is_active and user.password_hash is not None and user.role == auth_service.ROLE_ADMIN:
            token = auth_service.create_password_reset_token(db, user)
            audit.record(db, "auth.password_reset_requested", user=user, entity_type="user", entity_id=user.id)
            db.commit()
            email_service.send_password_reset_email(to_email=user.email, to_name=user.name, token=token)
    return {"message": FORGOT_PASSWORD_GENERIC_MESSAGE}


@router.post("/reset-password", response_model=AuthResponse)
def reset_password(body: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    """Consumes a one-time reset link (app/services/auth.py::consume_password_reset_token), sets the
    new password, and — like change-password — signs out every other session and returns a fresh
    pair so the device that just reset the password is immediately logged in."""
    try:
        auth_service.check_password_strength(body.new_password)
    except AuthError as e:
        raise HTTPException(status_code=422, detail=str(e))
    try:
        user = auth_service.consume_password_reset_token(db, body.token)
    except AuthError as e:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    user.password_hash = auth_service.hash_password(body.new_password)
    if user.last_login_at is None:  # closes a first-time Admin's forced password-change gate (see requires_password_change)
        user.last_login_at = auth_service.utcnow()
    auth_service.revoke_all_for_user(db, user.id)
    pair = auth_service.issue_tokens(db, user, request=request)
    audit.record(db, "auth.password_reset", user=user, entity_type="user", entity_id=user.id, details={"otherSessionsSignedOut": True})
    db.commit()
    return _response(db, user, pair)


CONSENT_STORAGE_MISSING = (
    "Consent can't be saved yet: the database update for it hasn't been applied. Ask an administrator to run the migration."
)


@router.post("/consent", response_model=UserOut)
def accept_consent(body: ConsentRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Accepts the business-user agreement on behalf of an organisation: the box must be ticked and both fields filled in."""
    organisation = " ".join(body.organisation_name.split())
    designation = " ".join(body.designation.split())
    if not body.agree:
        raise HTTPException(status_code=422, detail="Tick the box to agree before continuing.")
    if len(organisation) < 2:
        raise HTTPException(status_code=422, detail="Enter your company or organisation name.")
    if len(designation) < 2:
        raise HTTPException(status_code=422, detail="Enter your designation (your role in the organisation).")
    try:
        consent_service.accept(db, user, organisation, designation, request)
    except ConsentNotAllowed:
        raise HTTPException(status_code=403, detail="Only an Admin can accept the agreement for the organisation.")
    except ConsentStorageMissing:
        raise HTTPException(status_code=503, detail=CONSENT_STORAGE_MISSING)
    audit.record(
        db, "consent.accepted", user=user, entity_type="agreement", entity_id=user.tenant_id,
        details={"organisationName": organisation, "designation": designation, "version": consent_service.CONSENT_VERSION},
    )
    db.commit()
    return _user(db, user)


@router.post("/consent/withdraw", response_model=UserOut)
def withdraw_consent(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Withdraws the agreement (an Admin only). The app asks the Admin for it again at the next sign-in (the frontend signs them
    out), and the company's Users are not allowed in until an Admin accepts again."""
    try:
        withdrew = consent_service.withdraw(db, user, request)
    except ConsentNotAllowed:
        raise HTTPException(status_code=403, detail="Only an Admin can withdraw the agreement for the organisation.")
    except ConsentStorageMissing:
        raise HTTPException(status_code=503, detail=CONSENT_STORAGE_MISSING)
    if withdrew:
        audit.record(db, "consent.withdrawn", user=user, entity_type="agreement", entity_id=user.tenant_id)
    db.commit()
    return _user(db, user)
