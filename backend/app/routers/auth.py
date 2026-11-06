"""Login API: register, log in, refresh, log out, and the logged-in user's own profile.

New accounts are Admins; only the Super Admin gets the app UI right now (the frontend shows everyone else a
"coming soon" page). Nothing on the API restricts by role yet — `get_current_user` and `require_roles`
(app/services/auth.py) are what to put on routes when that changes."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserOut,
    user_out,
)
from app.services import auth as auth_service
from app.services.auth import AuthError, get_current_user

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _response(db: Session, user: User, pair: auth_service.TokenPair) -> AuthResponse:
    return AuthResponse(
        access_token=pair.access_token,
        refresh_token=pair.refresh_token,
        expires_in=pair.expires_in,
        user=user_out(user, auth_service.linked_providers(db, user.id)),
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
    return user_out(user, auth_service.linked_providers(db, user.id))


@router.patch("/me", response_model=UserOut)
def update_me(body: UpdateProfileRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Enter your name.")
    user.name = name
    db.commit()
    return user_out(user, auth_service.linked_providers(db, user.id))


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
