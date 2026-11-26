import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.catalogue import CATALOGUE, GRANTABLE_SUB_PAGES, LEVEL_EDIT, PAGE_KEYS, SUB_PAGE_KEYS
from app.models.user import ROLE_ADMIN, ROLE_USER, User
from app.schemas.user_admin import (
    AccessCatalogueOut,
    AssignedRecordOut,
    PagesBody,
    PagesOut,
    PageDefOut,
    PasswordReset,
    SubPageDefOut,
    TeamMemberCreate,
    TeamMemberListResponse,
    TeamMemberOut,
    TeamMemberUpdate,
    TenantInfoOut,
    UserAssignmentsOut,
)
from app.services import access as access_service
from app.services import auth as auth_service
from app.services import email_service
from app.services import team
from app.services.tenancy import Context, require_admin

# Users & Access (Settings). Admin only, and only ever the Admin's own tenant. A User cannot reach any of this.
router = APIRouter(prefix="/api/users", tags=["users"], dependencies=[Depends(require_admin)])
organization_router = APIRouter(prefix="/api/organization", tags=["users"], dependencies=[Depends(require_admin)])


def _member_out(user: User, access: dict[str, str], assigned: int) -> TeamMemberOut:
    is_admin = user.role == ROLE_ADMIN
    if is_admin:
        access = {key: LEVEL_EDIT for key in SUB_PAGE_KEYS}
    return TeamMemberOut(
        id=user.id,
        email=user.email,
        name=user.name,
        role=user.role,
        role_label=auth_service.ROLE_LABELS.get(user.role, user.role),
        is_active=user.is_active,
        pages=list(PAGE_KEYS) if is_admin else access_service.pages_from(access),
        access=access,
        assigned_count=0 if is_admin else assigned,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def _one(db: Session, ctx: Context, user: User) -> TeamMemberOut:
    access = team.access_by_user(db, [user.id]).get(user.id, {})
    return _member_out(user, access, team.assigned_counts(db, ctx).get(user.id, 0))


def _pages_out(access: dict[str, str]) -> PagesOut:
    return PagesOut(
        pages=[p for p in team.GRANTABLE_PAGES if p in access_service.pages_from(access)],
        available=list(team.GRANTABLE_PAGES),
        access=access,
        available_sub_pages=list(GRANTABLE_SUB_PAGES),
    )


@router.get("/access-catalogue", response_model=AccessCatalogueOut)
def access_catalogue():
    """Every page and sub-page with its readable name, for the Users & Access screen. The same list for every tenant."""
    return AccessCatalogueOut(
        pages=[
            PageDefOut(
                key=p.key,
                name=p.name,
                admin_only=p.admin_only,
                sub_pages=[SubPageDefOut(key=s.key, name=s.name, admin_only=s.admin_only or p.admin_only, server_enforced=s.server_enforced) for s in p.sub_pages],
            )
            for p in CATALOGUE
        ]
    )


@router.get("", response_model=TeamMemberListResponse)
def list_members(ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.scalars(select(User).where(User.tenant_id == ctx.tenant_id).order_by(User.role, func.lower(User.name))).all()
    access = team.access_by_user(db, [u.id for u in users])
    counts = team.assigned_counts(db, ctx)
    return TeamMemberListResponse(users=[_member_out(u, access.get(u.id, {}), counts.get(u.id, 0)) for u in users])


@router.post("", response_model=TeamMemberOut, status_code=201)
def create_member(body: TeamMemberCreate, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Add a User to this tenant. Always role `user`: an Admin is made by the platform, not here."""
    # Check the email and the grants before anything is created, so a bad value leaves nothing behind.
    team.check_member_email(db, ctx.tenant_id, body.email)
    access = team.validate_access(body.access) if body.access is not None else team.validate_access({p: LEVEL_EDIT for p in team.validate_pages(body.pages)})
    try:
        user = auth_service.create_password_user(
            db, email=body.email, name=body.name, password=body.password, role=ROLE_USER, tenant_id=ctx.tenant_id
        )
    except auth_service.AuthError as e:
        raise HTTPException(status_code=409 if "already exists" in str(e) else 422, detail=str(e))
    team.set_access(db, ctx, user, access)
    db.commit()
    # Best-effort: a flaky email provider must not undo an already-committed account creation, and
    # the Admin already has the password to hand to this person directly if the email never arrives.
    email_service.send_new_account_email(to_email=user.email, to_name=user.name, tenant_name=ctx.tenant.name)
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
    return _pages_out(team.access_by_user(db, [user.id]).get(user.id, {}))


@router.put("/{user_id}/pages", response_model=PagesOut)
def put_pages(user_id: uuid.UUID, body: PagesBody, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Give the User exactly this access (`access`: {sub_page_key: view | edit}; anything left out is No access). The older
    `pages` form (a list of pages, each at edit) still works. An empty list or map switches everything off."""
    user = team.get_managed_user(db, ctx, user_id)
    if body.access is not None:
        access = team.set_access(db, ctx, user, body.access)
    elif body.pages is not None:
        access = team.set_access(db, ctx, user, {key: LEVEL_EDIT for key in team.validate_pages(body.pages)})
    else:
        raise HTTPException(status_code=422, detail="Send `access` (or the older `pages`).")
    db.commit()
    return _pages_out(access)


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
        email_domains=team.allowed_email_domains(db, ctx.tenant_id),
    )
