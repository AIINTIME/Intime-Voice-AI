import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.access import PAGE_KEYS
from app.models.user import ROLE_ADMIN, ROLE_USER, User
from app.schemas.user_admin import (
    AssignedRecordOut,
    PagesBody,
    PagesOut,
    PasswordReset,
    TeamMemberCreate,
    TeamMemberListResponse,
    TeamMemberOut,
    TeamMemberUpdate,
    TenantInfoOut,
    UserAssignmentsOut,
)
from app.services import auth as auth_service
from app.services import team
from app.services.tenancy import Context, require_admin

# Users & Access (Settings). Admin only, and only ever the Admin's own tenant. A User cannot reach any of this.
router = APIRouter(prefix="/api/users", tags=["users"], dependencies=[Depends(require_admin)])
organization_router = APIRouter(prefix="/api/organization", tags=["users"], dependencies=[Depends(require_admin)])


def _member_out(user: User, pages: set[str], assigned: int) -> TeamMemberOut:
    is_admin = user.role == ROLE_ADMIN
    return TeamMemberOut(
        id=user.id,
        email=user.email,
        name=user.name,
        role=user.role,
        role_label=auth_service.ROLE_LABELS.get(user.role, user.role),
        is_active=user.is_active,
        pages=list(PAGE_KEYS) if is_admin else [p for p in PAGE_KEYS if p in pages],
        assigned_count=0 if is_admin else assigned,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def _one(db: Session, ctx: Context, user: User) -> TeamMemberOut:
    pages = team.pages_by_user(db, [user.id]).get(user.id, set())
    return _member_out(user, pages, team.assigned_counts(db, ctx).get(user.id, 0))


@router.get("", response_model=TeamMemberListResponse)
def list_members(ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.scalars(select(User).where(User.tenant_id == ctx.tenant_id).order_by(User.role, func.lower(User.name))).all()
    pages = team.pages_by_user(db, [u.id for u in users])
    counts = team.assigned_counts(db, ctx)
    return TeamMemberListResponse(users=[_member_out(u, pages.get(u.id, set()), counts.get(u.id, 0)) for u in users])


@router.post("", response_model=TeamMemberOut, status_code=201)
def create_member(body: TeamMemberCreate, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Add a User to this tenant. Always role `user`: an Admin is made by the platform, not here."""
    pages = team.validate_pages(body.pages)
    try:
        user = auth_service.create_password_user(
            db, email=body.email, name=body.name, password=body.password, role=ROLE_USER, tenant_id=ctx.tenant_id
        )
    except auth_service.AuthError as e:
        raise HTTPException(status_code=409 if "already exists" in str(e) else 422, detail=str(e))
    team.set_pages(db, ctx, user, pages)
    db.commit()
    return _one(db, ctx, user)


@router.patch("/{user_id}", response_model=TeamMemberOut)
def update_member(user_id: uuid.UUID, body: TeamMemberUpdate, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    user = team.get_managed_user(db, ctx, user_id)
    if body.name is not None:
        name = body.name.strip()
        if not name:
            raise HTTPException(status_code=422, detail="Enter a name.")
        user.name = name
    if body.is_active is not None and body.is_active != user.is_active:
        user.is_active = body.is_active
        if not body.is_active:
            auth_service.revoke_all_for_user(db, user.id)  # signed out everywhere; the access token ends at its own expiry
    db.commit()
    return _one(db, ctx, user)


@router.post("/{user_id}/password", status_code=204)
def reset_password(user_id: uuid.UUID, body: PasswordReset, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Set a new password for a User and sign them out everywhere."""
    user = team.get_managed_user(db, ctx, user_id)
    try:
        auth_service.check_password_strength(body.password)
    except auth_service.AuthError as e:
        raise HTTPException(status_code=422, detail=str(e))
    user.password_hash = auth_service.hash_password(body.password)
    auth_service.revoke_all_for_user(db, user.id)
    db.commit()


@router.get("/{user_id}/pages", response_model=PagesOut)
def get_pages(user_id: uuid.UUID, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    user = team.get_managed_user(db, ctx, user_id)
    granted = team.pages_by_user(db, [user.id]).get(user.id, set())
    return PagesOut(pages=[p for p in team.GRANTABLE_PAGES if p in granted], available=list(team.GRANTABLE_PAGES))


@router.put("/{user_id}/pages", response_model=PagesOut)
def put_pages(user_id: uuid.UUID, body: PagesBody, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Switch on exactly these pages for the User (an empty list switches everything off)."""
    user = team.get_managed_user(db, ctx, user_id)
    pages = team.set_pages(db, ctx, user, body.pages)
    db.commit()
    return PagesOut(pages=pages, available=list(team.GRANTABLE_PAGES))


@router.get("/{user_id}/assignments", response_model=UserAssignmentsOut)
def get_assignments(user_id: uuid.UUID, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    user = team.get_managed_user(db, ctx, user_id)
    return UserAssignmentsOut(
        assignments=[AssignedRecordOut(resource_type=t, resource_id=i, label=label) for t, i, label in team.assignments_of_user(db, ctx, user)]
    )


@organization_router.get("", response_model=TenantInfoOut)
def organization(ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    rows = dict(db.execute(select(User.role, func.count()).where(User.tenant_id == ctx.tenant_id).group_by(User.role)).all())
    return TenantInfoOut(
        id=ctx.tenant.id,
        name=ctx.tenant.name,
        slug=ctx.tenant.slug,
        status=ctx.tenant.status,
        user_count=rows.get(ROLE_USER, 0),
        admin_count=rows.get(ROLE_ADMIN, 0),
    )
