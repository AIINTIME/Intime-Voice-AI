"""Login API: register, log in, refresh, log out, and the logged-in user's own profile.

Everyone belongs to a tenant (a company). Login and sign-up both take the tenant's name; the account must belong to
that tenant and the tenant must be active. New accounts are Users with no pages until an Admin switches pages on.
The tenant-aware helpers for the rest of the API (`get_context`, `require_page`, ...) are in app/services/tenancy.py."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.tenant import Tenant
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    ConsentRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserOut,
    user_out,
)
from app.services import auth as auth_service
from app.services import consent as consent_service
from app.services import access as access_service
from app.services.auth import AuthError, get_current_user
from app.services.consent import ConsentStorageMissing

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _user(db: Session, user: User) -> UserOut:
    """The person as the app sees them: profile, linked logins, and where they stand on the business-user agreement."""
    levels = access_service.access_for(db, user)
    return user_out(
        user,
        auth_service.linked_providers(db, user.id),
        consent_service.current_state(db, user.id),
        tenant=db.get(Tenant, user.tenant_id),
        pages=access_service.pages_from(levels),
        access=levels,
    )


def _response(db: Session, user: User, pair: auth_service.TokenPair) -> AuthResponse:
    return AuthResponse(
        access_token=pair.access_token,
        refresh_token=pair.refresh_token,
        expires_in=pair.expires_in,
        user=_user(db, user),
    )


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    if not settings.allow_signup:
        raise HTTPException(status_code=403, detail="Sign-up is disabled.")
    tenant = auth_service.resolve_tenant(db, body.tenant)
    if not auth_service.tenant_is_active(tenant):
        # Same answer for an unknown and an inactive tenant: nobody can probe which tenant names exist.
        raise HTTPException(status_code=422, detail="We could not create the account. Check the details and try again.")
    try:
        user = auth_service.create_password_user(
            db, email=body.email, name=body.name, password=body.password, tenant_id=tenant.id
        )
    except AuthError as e:
        raise HTTPException(status_code=409 if "already exists" in str(e) else 422, detail=str(e))
    user.last_login_at = auth_service.utcnow()
    pair = auth_service.issue_tokens(db, user, request=request)
    db.commit()
    return _response(db, user, pair)


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    try:
        user = auth_service.authenticate_password(db, body.email, body.password, body.tenant)
    except AuthError as e:
        raise HTTPException(status_code=401, detail=str(e))
    user.last_login_at = auth_service.utcnow()
    pair = auth_service.issue_tokens(db, user, request=request)
    db.commit()
    return _response(db, user, pair)


@router.post("/refresh", response_model=AuthResponse)
def refresh(body: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    try:
        user, pair = auth_service.rotate_refresh_token(db, body.refresh_token, request=request)
    except AuthError as e:
        raise HTTPException(status_code=401, detail=str(e))
    db.commit()
    return _response(db, user, pair)


@router.post("/logout", status_code=204)
def logout(body: RefreshRequest, db: Session = Depends(get_db)):
    auth_service.revoke_refresh_token(db, body.refresh_token)
    db.commit()
    return Response(status_code=204)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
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
    user.password_hash = auth_service.hash_password(body.new_password)
    auth_service.revoke_all_for_user(db, user.id)
    pair = auth_service.issue_tokens(db, user, request=request)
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
    except ConsentStorageMissing:
        raise HTTPException(status_code=503, detail=CONSENT_STORAGE_MISSING)
    db.commit()
    return _user(db, user)


@router.post("/consent/withdraw", response_model=UserOut)
def withdraw_consent(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Withdraws the agreement. The app asks for it again at the next sign-in (the frontend signs the person out)."""
    try:
        consent_service.withdraw(db, user, request)
    except ConsentStorageMissing:
        raise HTTPException(status_code=503, detail=CONSENT_STORAGE_MISSING)
    db.commit()
    return _user(db, user)
