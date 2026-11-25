"""Login API: company sign-up, log in, refresh, log out, and the logged-in user's own profile.

Everyone belongs to a tenant (a company). Login takes the tenant's name; the account must belong to that tenant and the
tenant must be active. Sign-up is for a COMPANY: it creates the tenant (status `onboarding`, shown as "On verification")
and its first account, an Admin; nobody can log in until the Super Admin sets the tenant to `active`. Every other person
is added by that Admin (POST /api/users, app/routers/users.py) as a User with no pages until the Admin gives them some.
The tenant-aware helpers for the rest of the API (`get_context`, `require_page`, ...) are in app/services/tenancy.py."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.config import settings
from app.models.tenant import Tenant
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    ConsentRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    RegisterResponse,
    UpdateProfileRequest,
    UserOut,
    user_out,
)
from app.services import auth as auth_service
from app.services import consent as consent_service
from app.services import signup_limits
from app.services import access as access_service
from app.services.auth import AuthError, ConsentRequired, SignupConflict, TenantNotActive, get_current_user, get_current_user_even_if_blocked
from app.services.consent import ConsentNotAllowed, ConsentStorageMissing

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _user(db: Session, user: User) -> UserOut:
    """The person as the app sees them: profile, linked logins, and where they stand on the business-user agreement."""
    levels = access_service.access_for(db, user)
    return user_out(
        user,
        auth_service.linked_providers(db, user.id),
        consent_service.current_state(db, user.id, user),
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


def _client_ip(request: Request) -> str:
    # nginx terminates TLS in front of the backend; the real client is the first X-Forwarded-For hop.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/register", response_model=RegisterResponse, status_code=201)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    """Company sign-up. Creates the tenant as `onboarding` ("on verification") and its first Admin. Issues no tokens."""
    if not settings.allow_signup:
        raise HTTPException(status_code=403, detail="Sign-up is disabled.")
    blocked = signup_limits.check_and_record(_client_ip(request))
    if blocked:
        raise HTTPException(status_code=429, detail=blocked)
    try:
        tenant, _admin = auth_service.register_company(
            db, company_name=body.company_name, name=body.name, email=body.email, password=body.password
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
        raise HTTPException(status_code=409, detail="This company name or email is already registered.")
    return RegisterResponse(
        status=tenant.status,
        company=tenant.name,
        message="Your company is on verification. You can log in once it has been activated.",
    )


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    try:
        user = auth_service.authenticate_password(db, body.email, body.password, body.tenant)
    except (TenantNotActive, ConsentRequired) as e:  # right credentials, but the company cannot be used yet: say why
        raise HTTPException(status_code=403, detail=str(e))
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
    except ConsentRequired as e:
        raise HTTPException(status_code=403, detail=str(e))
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
    except ConsentNotAllowed:
        raise HTTPException(status_code=403, detail="Only an Admin can accept the agreement for the organisation.")
    except ConsentStorageMissing:
        raise HTTPException(status_code=503, detail=CONSENT_STORAGE_MISSING)
    db.commit()
    return _user(db, user)


@router.post("/consent/withdraw", response_model=UserOut)
def withdraw_consent(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Withdraws the agreement (an Admin only). The app asks the Admin for it again at the next sign-in (the frontend signs them
    out), and the company's Users are not allowed in until an Admin accepts again."""
    try:
        consent_service.withdraw(db, user, request)
    except ConsentNotAllowed:
        raise HTTPException(status_code=403, detail="Only an Admin can withdraw the agreement for the organisation.")
    except ConsentStorageMissing:
        raise HTTPException(status_code=503, detail=CONSENT_STORAGE_MISSING)
    db.commit()
    return _user(db, user)
