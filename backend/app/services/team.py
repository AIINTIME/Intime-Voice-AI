"""What an Admin does to the people and records of their own tenant: grant pages, assign records, list who has what.

Every function runs on a session already bound to the Admin's tenant (app/services/tenancy.py), and still names the
tenant explicitly: these are the operations that decide who sees what, so they never rely on the safety net alone."""

import uuid

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.access import PAGE_KEYS, RESOURCE_TYPES, ResourceAssignment, UserPageAccess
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
from app.models.user import ROLE_USER, User
from app.services.tenancy import Context

# The Developers page (API keys, MCP) is for Admins only for now, so an Admin cannot switch it on for a User.
ADMIN_ONLY_PAGES = ("developers",)
GRANTABLE_PAGES = tuple(key for key in PAGE_KEYS if key not in ADMIN_ONLY_PAGES)

OPTIONS_LIMIT = 500  # records listed per type in the assignment picker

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


def validate_pages(pages: list[str]) -> list[str]:
    """The cleaned list (no repeats, sidebar order). 422 for an unknown page; the Developers page cannot be granted."""
    unknown = [p for p in pages if p not in PAGE_KEYS]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown page: {unknown[0]}.")
    admin_only = [p for p in pages if p in ADMIN_ONLY_PAGES]
    if admin_only:
        raise HTTPException(status_code=422, detail="The Developers page is for Admins only.")
    wanted = set(pages)
    return [p for p in GRANTABLE_PAGES if p in wanted]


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


def set_pages(db: Session, ctx: Context, user: User, pages: list[str]) -> list[str]:
    """Replace the pages switched on for `user` with exactly `pages`."""
    wanted = validate_pages(pages)
    existing = set(db.scalars(select(UserPageAccess.page_key).where(UserPageAccess.user_id == user.id)))
    stale = existing - set(wanted)
    if stale:
        db.execute(delete(UserPageAccess).where(UserPageAccess.user_id == user.id, UserPageAccess.page_key.in_(stale)))
    for key in wanted:
        if key not in existing:
            db.add(UserPageAccess(tenant_id=ctx.tenant_id, user_id=user.id, page_key=key, granted_by=ctx.user.id))
    db.flush()
    return wanted


def pages_by_user(db: Session, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, set[str]]:
    out: dict[uuid.UUID, set[str]] = {}
    if not user_ids:
        return out
    for uid, key in db.execute(select(UserPageAccess.user_id, UserPageAccess.page_key).where(UserPageAccess.user_id.in_(user_ids))):
        out.setdefault(uid, set()).add(key)
    return out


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
