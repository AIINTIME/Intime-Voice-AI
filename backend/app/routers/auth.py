"""Login API: register, log in, refresh, log out, and the logged-in user's own profile.

New accounts are Users; only Admin accounts (the tenant dashboard) get the app UI right now, and the frontend shows
everyone else a "coming soon" page. The Super Admin dashboard is not built yet. Nothing on the API restricts by role yet — `get_current_user` and `require_roles`
(app/services/auth.py) are what to put on routes when that changes."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.user import ROLE_SUPER_ADMIN, User
from app.schemas.auth import (
    AccountAccessOut,
    AuthResponse,
    ChangePasswordRequest,
    ConsentRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    SubscriptionRequest,
    UpdateProfileRequest,
    UserOut,
    user_out,
)
from app.services import auth as auth_service
from app.services import consent as consent_service
from app.services.auth import ROLE_LABELS, AuthError, get_current_user, require_roles
from app.services.consent import ConsentStorageMissing

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _user(db: Session, user: User) -> UserOut:
    """The person as the app sees them: profile, linked logins, and where they stand on the business-user agreement."""
    return user_out(user, auth_service.linked_providers(db, user.id), consent_service.current_state(db, user.id))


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
    try:
        user = auth_service.create_password_user(db, email=body.email, name=body.name, password=body.password)
    except AuthError as e:
        raise HTTPException(status_code=409 if "already exists" in str(e) else 422, detail=str(e))
    user.last_login_at = auth_service.utcnow()
    pair = auth_service.issue_tokens(db, user, request=request)
    db.commit()
    return _response(db, user, pair)


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    try:
        user = auth_service.authenticate_password(db, body.email, body.password)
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


# ---------- dashboard access (super admin only) ----------


def _account(user: User) -> AccountAccessOut:
    return AccountAccessOut(
        id=user.id,
        email=user.email,
        name=user.name,
        role=user.role,
        role_label=ROLE_LABELS.get(user.role, user.role),
        is_active=user.is_active,
        subscribed=user.subscribed,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


@router.get("/users", response_model=list[AccountAccessOut])
def list_accounts(_: User = Depends(require_roles(ROLE_SUPER_ADMIN)), db: Session = Depends(get_db)):
    """Every account with its dashboard-access switch, for a super admin to manage. Oldest first."""
    return [_account(u) for u in db.scalars(select(User).order_by(User.created_at, User.email)).all()]


@router.patch("/users/{user_id}/subscription", response_model=AccountAccessOut)
def set_subscription(
    user_id: uuid.UUID,
    body: SubscriptionRequest,
    _: User = Depends(require_roles(ROLE_SUPER_ADMIN)),
    db: Session = Depends(get_db),
):
    """Turns dashboard access on or off for an Admin or User account. Super admins always have it, so theirs can't be changed."""
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Account not found.")
    if target.role == ROLE_SUPER_ADMIN:
        raise HTTPException(status_code=400, detail="Super admins always have dashboard access.")
    target.subscribed = body.subscribed
    db.commit()
    return _account(target)
