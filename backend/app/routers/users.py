import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.catalogue import CATALOGUE, CHILDREN, GRANTABLE_SUB_PAGES, LEVEL_EDIT, SUB_PAGE_KEYS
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
from app.services import audit
from app.services import auth as auth_service
from app.services import email_service
from app.services import team
from app.services.tenancy import Context, require_admin, require_admin_page

# Users & Access (Settings). Admin only, and only ever the Admin's own tenant. A User cannot reach any of this.
router = APIRouter(prefix="/api/users", tags=["users"], dependencies=[Depends(require_admin_page("settings.users_access"))])
# The Organization tab and the Users & Access tab both read the organization, so either page opens it.
organization_router = APIRouter(
    prefix="/api/organization", tags=["users"], dependencies=[Depends(require_admin_page("settings.organization", "settings.users_access"))]
)


def _member_out(user: User, access: dict[str, str], assigned: int, company: dict[str, str]) -> TeamMemberOut:
    """`access` is what is stored for a User. What is shown is what counts: inside what the company has. An Admin has all
    of what the company has."""
    is_admin = user.role == ROLE_ADMIN
    if is_admin:
        access = {key: company[key] for key in SUB_PAGE_KEYS if key in company}
    else:
        access = access_service.clamp_to_company(access, company)
    return TeamMemberOut(
        id=user.id,
        email=user.email,
        name=user.name,
        role=user.role,
        role_label=auth_service.ROLE_LABELS.get(user.role, user.role),
        is_active=user.is_active,
        pages=access_service.pages_from(access),
        access=access,
        assigned_count=0 if is_admin else assigned,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def _one(db: Session, ctx: Context, user: User) -> TeamMemberOut:
    access = team.access_by_user(db, [user.id]).get(user.id, {})
    company = access_service.company_levels(db, ctx.tenant_id)
    return _member_out(user, access, team.assigned_counts(db, ctx).get(user.id, 0), company)


def _pages_out(access: dict[str, str], company: dict[str, str]) -> PagesOut:
    """`available` is what an Admin may give: the grantable pages the company has. `access` is cut down to the company."""
    access = access_service.clamp_to_company(access, company)
    sub_pages = [k for k in GRANTABLE_SUB_PAGES if k in company]
    return PagesOut(
        pages=[p for p in team.GRANTABLE_PAGES if p in access_service.pages_from(access)],
        available=[p for p in team.GRANTABLE_PAGES if any(c in sub_pages for c in CHILDREN[p])],
        access=access,
        available_sub_pages=sub_pages,
    )


@router.get("/access-catalogue", response_model=AccessCatalogueOut)
def access_catalogue(ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Every page and sub-page with its readable name, for the Users & Access screen. The list is the same for every company;
    `company_level` says what THIS company has ("view", "edit", or null when the platform has not switched it on). The screen
    greys out what the company does not have."""
    company = access_service.company_levels(db, ctx.tenant_id)
    return AccessCatalogueOut(
        pages=[
            PageDefOut(
                key=p.key,
                name=p.name,
                admin_only=p.admin_only,
                company_level=max((company[s.key] for s in p.sub_pages if s.key in company), key=lambda lv: lv == "edit", default=None),
                sub_pages=[
                    SubPageDefOut(
                        key=s.key,
                        name=s.name,
                        admin_only=s.admin_only or p.admin_only,
                        server_enforced=s.server_enforced,
                        company_level=company.get(s.key),
                    )
                    for s in p.sub_pages
                ],
            )
            for p in CATALOGUE
        ]
    )


@router.get("", response_model=TeamMemberListResponse)
def list_members(ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.scalars(select(User).where(User.tenant_id == ctx.tenant_id).order_by(User.role, func.lower(User.name))).all()
    access = team.access_by_user(db, [u.id for u in users])
    counts = team.assigned_counts(db, ctx)
    company = access_service.company_levels(db, ctx.tenant_id)
    return TeamMemberListResponse(users=[_member_out(u, access.get(u.id, {}), counts.get(u.id, 0), company) for u in users])


@router.post("", response_model=TeamMemberOut, status_code=201)
def create_member(body: TeamMemberCreate, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Add a User to this tenant. Always role `user`: an Admin is made by the platform, not here."""
    # Check the email and the grants before anything is created, so a bad value leaves nothing behind.
    team.check_member_email(db, ctx.tenant_id, body.email)
    # (the company's pages are the ceiling: a grant past them is refused here, before the account exists)
    access = team.check_new_access(db, ctx, body.access if body.access is not None else {p: LEVEL_EDIT for p in team.validate_pages(body.pages)})
    try:
        user = auth_service.create_password_user(
            db, email=body.email, name=body.name, password=body.password, role=ROLE_USER, tenant_id=ctx.tenant_id
        )
    except auth_service.AuthError as e:
        raise HTTPException(status_code=409 if "already exists" in str(e) else 422, detail=str(e))
    team.set_access(db, ctx, user, access)
    audit.record(
        db, "user.created", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="user", entity_id=user.id,
        details={"email": user.email, "role": user.role, "access": access},
    )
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
        if name != user.name:
            audit.record(db, "user.renamed", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="user", entity_id=user.id, details={"from": user.name, "to": name})
        user.name = name
    if body.is_active is not None and body.is_active != user.is_active:
        user.is_active = body.is_active
        if not body.is_active:
            auth_service.revoke_all_for_user(db, user.id)  # signed out everywhere; the access token ends at its own expiry
        audit.record(
            db, "user.activated" if body.is_active else "user.deactivated", user=ctx.user, tenant_id=ctx.tenant_id,
            entity_type="user", entity_id=user.id, details={"email": user.email},
        )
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
    audit.record(
        db, "user.password_reset_by_admin", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="user", entity_id=user.id,
        details={"email": user.email, "signedOutEverywhere": True},
    )
    db.commit()


@router.get("/{user_id}/pages", response_model=PagesOut)
def get_pages(user_id: uuid.UUID, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    user = team.get_managed_user(db, ctx, user_id)
    return _pages_out(team.access_by_user(db, [user.id]).get(user.id, {}), access_service.company_levels(db, ctx.tenant_id))


@router.put("/{user_id}/pages", response_model=PagesOut)
def put_pages(user_id: uuid.UUID, body: PagesBody, ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    """Give the User exactly this access (`access`: {sub_page_key: view | edit}; anything left out is No access). The older
    `pages` form (a list of pages, each at edit) still works. An empty list or map switches everything off."""
    user = team.get_managed_user(db, ctx, user_id)
    before = dict(team.access_by_user(db, [user.id]).get(user.id, {}))
    if body.access is not None:
        access = team.set_access(db, ctx, user, body.access)
    elif body.pages is not None:
        access = team.set_access(db, ctx, user, {key: LEVEL_EDIT for key in team.validate_pages(body.pages)})
    else:
        raise HTTPException(status_code=422, detail="Send `access` (or the older `pages`).")
    audit.record(
        db, "user.access_changed", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="user", entity_id=user.id,
        details={"email": user.email, "before": before, "after": dict(access)},
    )
    db.commit()
    return _pages_out(access, access_service.company_levels(db, ctx.tenant_id))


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
