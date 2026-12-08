"""What an Admin does to the people and records of their own tenant: grant pages, assign records, list who has what.

Every function runs on a session already bound to the Admin's tenant (app/services/tenancy.py), and still names the
tenant explicitly: these are the operations that decide who sees what, so they never rely on the safety net alone."""

import uuid

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.access import RESOURCE_TYPES, ResourceAssignment, SubPage, UserPageAccess
from app.models.catalogue import (
    ADMIN_ONLY_SUB_PAGES,
    CATALOGUE,
    CHILDREN,
    GRANTABLE_PAGES,
    GRANTABLE_SUB_PAGES,
    LEVELS,
    SUB_PAGE_KEYS,
    level_at_least,
    sub_page_id,
)
from app.models.agent import Agent
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.campaign import Campaign
from app.models.contact import Contact
from app.models.evaluator import Evaluator
from app.models.integration import Integration
from app.models.knowledge import KnowledgeBase
from app.models.phone_number import PhoneNumber
from app.models.regression import RegressionScenario
from app.models.support_ticket import SupportTicket
from app.models.tool import Tool
from app.models.user import ROLE_ADMIN, ROLE_USER, User
from app.services import access as access_service
from app.services.tenancy import Context

# GRANTABLE_PAGES / GRANTABLE_SUB_PAGES (app/models/catalogue.py) are what an Admin may give a User. The Developers page
# (API Keys, MCP), Users & Access and the Audit Logs tab are for Admins only, so no grant can ever include them.

OPTIONS_LIMIT = 500  # records listed per type in the assignment picker

# Free and personal mail providers. An address at one of these says nothing about a company, so it is never a company's
# domain: a company whose Admins all use one has no email rule (it cannot be enforced) and its Admin may add any address.
FREE_MAIL_DOMAINS = frozenset(
    {
        "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "yahoo.co.uk", "ymail.com", "rocketmail.com",
        "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me",
        "protonmail.com", "pm.me", "zoho.com", "rediffmail.com", "mail.com", "gmx.com", "yandex.com", "tutanota.com",
    }
)


def email_domain(email: str) -> str:
    """The part after the last @, lower-cased ("" if there is no @)."""
    return email.rsplit("@", 1)[1].strip().lower() if "@" in email else ""


def allowed_email_domains(db: Session, tenant_id: uuid.UUID) -> list[str]:
    """The domains a User of this company's email must be at: the domains of its active Admins' own addresses, without free
    mail providers. An empty list means no rule (every Admin uses free mail, so no company domain can be enforced)."""
    rows = db.execute(select(User.email, User.is_active).where(User.tenant_id == tenant_id, User.role == ROLE_ADMIN)).all()
    domains = {email_domain(email) for email, active in rows if active}  # filtered here: same on PostgreSQL and the SQLite of the tests
    return sorted(d for d in domains if d and d not in FREE_MAIL_DOMAINS)


def check_member_email(db: Session, tenant_id: uuid.UUID, email: str) -> None:
    """422 unless the new User's email is at the company's domain (see allowed_email_domains). An address with no @ is left to
    the normal email validation."""
    domain = email_domain(email)
    allowed = allowed_email_domains(db, tenant_id)
    if domain and allowed and domain not in allowed:
        shown = " or ".join("@" + d for d in allowed)
        raise HTTPException(status_code=422, detail=f"Use an email address at your company's domain: {shown}.")

# resource type -> (model, column shown as the record's name). Agents and contacts are soft-deleted: deleted ones are hidden.
_SIMPLE = {
    "agent": (Agent, Agent.name),
    "knowledge_base": (KnowledgeBase, KnowledgeBase.name),
    "tool": (Tool, Tool.name),
    "phone_number": (PhoneNumber, PhoneNumber.number),
    "contact": (Contact, Contact.name),
    "campaign": (Campaign, Campaign.name),
    "evaluator": (Evaluator, Evaluator.name),
    "regression_scenario": (RegressionScenario, RegressionScenario.name),
    "integration": (Integration, Integration.name),
}
_SOFT_DELETED = {"agent", "contact"}


def validate_resource_type(resource_type: str) -> None:
    if resource_type not in RESOURCE_TYPES:
        raise HTTPException(status_code=422, detail=f"Unknown record type '{resource_type}'.")


def _expand(key: str) -> list[str]:
    """The sub-pages a grant key stands for: a page key means all of its sub-pages that can be granted (422 if it has none)."""
    if key in CHILDREN:
        grantable = [c for c in CHILDREN[key] if c not in ADMIN_ONLY_SUB_PAGES]
        if not grantable:
            raise HTTPException(status_code=422, detail=f"The {key.replace('_', ' ').title()} page is for Admins only.")
        return grantable
    if key in SUB_PAGE_KEYS:
        if key in ADMIN_ONLY_SUB_PAGES:
            raise HTTPException(status_code=422, detail=f"{key} is for Admins only.")
        return [key]
    raise HTTPException(status_code=422, detail=f"Unknown page: {key}.")


def validate_access(access: dict[str, str]) -> dict[str, str]:
    """The cleaned {sub_page_key: level}. Keys may be sub-pages or whole pages (a page key sets all its sub-pages); a
    sub-page key overrides the page key regardless of order. 422 for an unknown key, an Admin-only one or a bad level."""
    out: dict[str, str] = {}
    for key, level in sorted(access.items(), key=lambda kv: kv[0] not in CHILDREN):  # pages first, then sub-pages override
        if level not in LEVELS:
            raise HTTPException(status_code=422, detail=f"Unknown access level '{level}'. Use view or edit.")
        for sub in _expand(key):
            out[sub] = level
    return {key: out[key] for key in GRANTABLE_SUB_PAGES if key in out}  # catalogue order


def validate_pages(pages: list[str]) -> list[str]:
    """The cleaned list (no repeats, sidebar order). 422 for an unknown page; an Admin-only page cannot be granted.
    (The older, simpler grant: a list of pages, each at Edit. Sub-page keys are accepted too.)"""
    for key in pages:
        _expand(key)  # raises 422
    wanted = set(pages)
    return [p for p in GRANTABLE_PAGES if p in wanted] + [s for s in GRANTABLE_SUB_PAGES if s in wanted]


def get_member(db: Session, ctx: Context, user_id: uuid.UUID) -> User:
    """A person of this tenant, or 404 (another tenant's user looks exactly like one that does not exist)."""
    user = db.scalar(select(User).where(User.id == user_id, User.tenant_id == ctx.tenant_id))
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    return user


def get_managed_user(db: Session, ctx: Context, user_id: uuid.UUID) -> User:
    """A User (not an Admin) of this tenant. Admin accounts are not edited through the Users & Access screen."""
    user = get_member(db, ctx, user_id)
    if user.role != ROLE_USER:
        raise HTTPException(status_code=403, detail="Admin accounts cannot be changed here.")
    return user


def set_access(db: Session, ctx: Context, user: User, access: dict[str, str]) -> dict[str, str]:
    """Replace what `user` may do with exactly `access` ({sub_page_key: "view" | "edit"}; a sub-page that is left out has
    no access). Returns the cleaned map that was stored.

    The company is the ceiling: a sub-page the company does not have, or a level above the company's, is refused (422). A
    grant that is already stored for a sub-page the company does not have is left exactly as it is: it does nothing now, and
    it works again if the platform switches the page back on."""
    company = access_service.company_levels(db, ctx.tenant_id)
    wanted = validate_access(access)
    rows = db.execute(
        select(UserPageAccess, SubPage.key).join(SubPage, SubPage.id == UserPageAccess.sub_page_id).where(UserPageAccess.user_id == user.id)
    ).all()
    existing = {key: row for row, key in rows}
    refuse_above_company(company, wanted, {key: row.level for key, row in existing.items()})
    for key, row in existing.items():
        if key not in company:
            continue  # closed page: leave the stored grant alone
        if key not in wanted:
            db.delete(row)
        elif row.level != wanted[key]:
            row.level = wanted[key]
    for key, level in wanted.items():
        if key not in existing and key in company:
            db.add(UserPageAccess(tenant_id=ctx.tenant_id, user_id=user.id, sub_page_id=sub_page_id(key), level=level, granted_by=ctx.user.id))
    db.flush()
    return {key: level for key, level in wanted.items() if key in company}


def refuse_above_company(company: dict[str, str], wanted: dict[str, str], existing: dict[str, str]) -> None:
    """422 if `wanted` gives a sub-page the company does not have, or a level above the company's. `existing` is what is
    already stored for this person: a grant on a closed page that comes back unchanged is not refused."""
    for key, level in wanted.items():
        if key not in company:
            if existing.get(key) == level:
                continue
            raise HTTPException(status_code=422, detail=f"{_label(key)} is not enabled for your organization. Contact support to have it switched on.")
        if not level_at_least(company[key], level):
            raise HTTPException(status_code=422, detail=f"{_label(key)} is enabled for your organization at View only, so Edit cannot be given.")


def check_new_access(db: Session, ctx: Context, access: dict[str, str]) -> dict[str, str]:
    """The cleaned `access` for a person who has nothing stored yet (a new User), or 422 if it goes past the company."""
    wanted = validate_access(access)
    refuse_above_company(access_service.company_levels(db, ctx.tenant_id), wanted, {})
    return wanted


def _label(key: str) -> str:
    """A readable name for a page or sub-page key, for an error message."""
    for page in CATALOGUE:
        if page.key == key:
            return f"The {page.name} page"
        for sub in page.sub_pages:
            if sub.key == key:
                return sub.name if len(page.sub_pages) == 1 else f"{page.name}, {sub.name}"
    return key


def set_pages(db: Session, ctx: Context, user: User, pages: list[str]) -> list[str]:
    """The older grant: exactly these pages, each at Edit. Returns the page keys that are open afterwards."""
    from app.services.access import pages_from

    return pages_from(set_access(db, ctx, user, {key: "edit" for key in validate_pages(pages)}))


def access_by_user(db: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, dict[str, str]]:
    """user id -> {sub_page_key: level} for these Users (Admin-only sub-pages and unknown keys are dropped)."""
    out: dict[uuid.UUID, dict[str, str]] = {}
    if not user_ids:
        return out
    rows = db.execute(
        select(UserPageAccess.user_id, SubPage.key, UserPageAccess.level)
        .join(SubPage, SubPage.id == UserPageAccess.sub_page_id)
        .where(UserPageAccess.user_id.in_(user_ids))
    )
    for uid, key, level in rows:
        if key in SUB_PAGE_KEYS and key not in ADMIN_ONLY_SUB_PAGES and level in LEVELS:
            out.setdefault(uid, {})[key] = level
    return out


def pages_by_user(db: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, set[str]]:
    """user id -> the page keys that have at least one sub-page open."""
    from app.services.access import pages_from

    return {uid: set(pages_from(levels)) for uid, levels in access_by_user(db, user_ids).items()}


def assigned_counts(db: Session, ctx: Context) -> dict[uuid.UUID, int]:
    rows = db.execute(
        select(ResourceAssignment.user_id, func.count())
        .where(ResourceAssignment.tenant_id == ctx.tenant_id)
        .group_by(ResourceAssignment.user_id)
    )
    return {uid: n for uid, n in rows}


# ---------------------------------------------------------------- records

def record_labels(db: Session, ctx: Context, resource_type: str, ids: list[uuid.UUID] | None = None) -> dict[uuid.UUID, str]:
    """id -> display name of this tenant's records of one type (all of them, or just `ids`)."""
    validate_resource_type(resource_type)
    if ids is not None and not ids:
        return {}
    if resource_type in _SIMPLE:
        model, column = _SIMPLE[resource_type]
        stmt = select(model.id, column).where(model.tenant_id == ctx.tenant_id)
        if resource_type in _SOFT_DELETED:
            stmt = stmt.where(model.deleted_at.is_(None))
        if ids is not None:
            stmt = stmt.where(model.id.in_(ids))
        else:
            stmt = stmt.order_by(column).limit(OPTIONS_LIMIT)
        return {rid: label for rid, label in db.execute(stmt)}
    if resource_type == "support_ticket":
        stmt = select(SupportTicket.id, SupportTicket.number, SupportTicket.subject).where(SupportTicket.tenant_id == ctx.tenant_id)
        if ids is not None:
            stmt = stmt.where(SupportTicket.id.in_(ids))
        else:
            stmt = stmt.order_by(SupportTicket.number.desc()).limit(OPTIONS_LIMIT)
        return {rid: f"#{number} {subject}" for rid, number, subject in db.execute(stmt)}
    # agent_routing_rule: "Agent name, +91..., inbound"
    stmt = (
        select(AgentRoutingRule.id, Agent.name, PhoneNumber.number, AgentRoutingRule.direction)
        .join(Agent, Agent.id == AgentRoutingRule.agent_id)
        .join(PhoneNumber, PhoneNumber.id == AgentRoutingRule.phone_number_id)
        .where(AgentRoutingRule.tenant_id == ctx.tenant_id)
    )
    if ids is not None:
        stmt = stmt.where(AgentRoutingRule.id.in_(ids))
    else:
        stmt = stmt.order_by(Agent.name).limit(OPTIONS_LIMIT)
    return {rid: f"{name}, {number}, {direction}" for rid, name, number, direction in db.execute(stmt)}


def assignees_by_record(db: Session, ctx: Context, resource_type: str, ids: list[uuid.UUID]) -> dict[uuid.UUID, list[uuid.UUID]]:
    out: dict[uuid.UUID, list[uuid.UUID]] = {}
    if not ids:
        return out
    rows = db.execute(
        select(ResourceAssignment.resource_id, ResourceAssignment.user_id).where(
            ResourceAssignment.tenant_id == ctx.tenant_id,
            ResourceAssignment.resource_type == resource_type,
            ResourceAssignment.resource_id.in_(ids),
        )
    )
    for rid, uid in rows:
        out.setdefault(rid, []).append(uid)
    return out


def set_assignees(db: Session, ctx: Context, resource_type: str, resource_id: uuid.UUID, user_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    """Make `user_ids` exactly the people this record is assigned to. The record must exist in this tenant and every person
    must be a User of this tenant (an Admin already sees everything, so assigning to one is meaningless)."""
    validate_resource_type(resource_type)
    if not record_labels(db, ctx, resource_type, [resource_id]):
        raise HTTPException(status_code=404, detail="Record not found.")
    wanted = list(dict.fromkeys(user_ids))
    if wanted:
        found = set(
            db.scalars(select(User.id).where(User.id.in_(wanted), User.tenant_id == ctx.tenant_id, User.role == ROLE_USER))
        )
        if found != set(wanted):
            raise HTTPException(status_code=422, detail="You can only assign a record to Users of your own organization.")
    current = {
        row.user_id: row
        for row in db.scalars(
            select(ResourceAssignment).where(
                ResourceAssignment.tenant_id == ctx.tenant_id,
                ResourceAssignment.resource_type == resource_type,
                ResourceAssignment.resource_id == resource_id,
            )
        )
    }
    for uid, row in current.items():
        if uid not in wanted:
            db.delete(row)
    for uid in wanted:
        if uid not in current:
            db.add(
                ResourceAssignment(
                    tenant_id=ctx.tenant_id, user_id=uid, resource_type=resource_type, resource_id=resource_id, assigned_by=ctx.user.id
                )
            )
    db.flush()
    return wanted


def assignments_of_user(db: Session, ctx: Context, user: User) -> list[tuple[str, uuid.UUID, str]]:
    """(type, id, name) of every record assigned to `user`. A record that was deleted since is left out."""
    rows = db.execute(
        select(ResourceAssignment.resource_type, ResourceAssignment.resource_id).where(
            ResourceAssignment.tenant_id == ctx.tenant_id, ResourceAssignment.user_id == user.id
        )
    ).all()
    by_type: dict[str, list[uuid.UUID]] = {}
    for rtype, rid in rows:
        if rtype in RESOURCE_TYPES:
            by_type.setdefault(rtype, []).append(rid)
    out: list[tuple[str, uuid.UUID, str]] = []
    for rtype in RESOURCE_TYPES:
        labels = record_labels(db, ctx, rtype, by_type.get(rtype, []))
        out.extend((rtype, rid, labels[rid]) for rid in by_type.get(rtype, []) if rid in labels)
    return out
