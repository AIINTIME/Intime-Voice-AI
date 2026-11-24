"""Which pages a person may open and which records they may see.

The rules (Role_update_prd.md):
  * An Admin sees every page and every record of their own tenant.
  * A User sees only the pages an Admin switched on for them (`user_page_access`) and only the records that are
    assigned to them (`resource_assignments`) or that they created (`created_by_user_id`).
  * Nobody ever sees another tenant's records.

Routes use `require_page(...)` and the helpers in app/services/tenancy.py; this module holds the lookups."""

import uuid

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.access import ResourceAssignment, SubPage, UserPageAccess
from app.models.catalogue import (
    ADMIN_ONLY_SUB_PAGES,
    LEVEL_EDIT,
    LEVELS,
    PAGE_KEYS,
    SUB_PAGE_KEYS,
    effective_levels,
)
from app.models.user import ROLE_ADMIN, User

# Which `resource_assignments.resource_type` a record table is assigned under.
RESOURCE_TYPE_BY_TABLE = {
    "agents": "agent",
    "knowledge_bases": "knowledge_base",
    "tools": "tool",
    "phone_numbers": "phone_number",
    "agent_routing_rules": "agent_routing_rule",
    "contacts": "contact",
    "campaigns": "campaign",
    "evaluators": "evaluator",
    "regression_scenarios": "regression_scenario",
    "integrations": "integration",
    "support_tickets": "support_ticket",
}


# Child tables follow their parent: a User sees a row only if they can see the parent it hangs off.
# table -> (column that points at the parent, the parent's table). A row with no parent (an ad-hoc call with no agent)
# is therefore visible to an Admin only.
PARENT_LINKS = {
    "calls": ("agent_id", "agents"),
    "scheduled_calls": ("agent_id", "agents"),
    "agent_versions": ("agent_id", "agents"),
    "playground_sessions": ("agent_id", "agents"),
    "agent_knowledge_bases": ("agent_id", "agents"),
    "regression_runs": ("agent_id", "agents"),
    "regression_run_results": ("run_id", "regression_runs"),
    "knowledge_documents": ("collection_id", "knowledge_bases"),
    "campaign_contacts": ("campaign_id", "campaigns"),
    "contact_audit_logs": ("contact_id", "contacts"),
    "integration_deliveries": ("integration_id", "integrations"),
    "support_ticket_comments": ("ticket_id", "support_tickets"),
    "support_ticket_attachments": ("ticket_id", "support_tickets"),
    "support_ticket_events": ("ticket_id", "support_tickets"),
}


def _model_for_table(table_name: str):
    from app.database import Base

    for mapper in Base.registry.mappers:
        if mapper.class_.__tablename__ == table_name:
            return mapper.class_
    raise ValueError(f"no model for table {table_name}")


def access_for(db: Session, user: User) -> dict[str, str]:
    """What this person may do on each sub-page: {sub_page_key: "view" | "edit"}. A sub-page that is missing means No
    access. An Admin gets every sub-page at edit (no rows are stored for an Admin, so a sub-page added later is theirs at
    once). A User gets what their rows say, except sub-pages that are Admin-only, which a row can never give."""
    if user.role == ROLE_ADMIN:
        return {key: LEVEL_EDIT for key in SUB_PAGE_KEYS}
    rows = db.execute(
        select(SubPage.key, UserPageAccess.level)
        .join(SubPage, SubPage.id == UserPageAccess.sub_page_id)
        .where(UserPageAccess.user_id == user.id)
    ).all()
    return {key: level for key, level in rows if key in SUB_PAGE_KEYS and key not in ADMIN_ONLY_SUB_PAGES and level in LEVELS}


def pages_from(sub_levels: dict[str, str]) -> list[str]:
    """The page keys that have at least one sub-page open, in sidebar order."""
    levels = effective_levels(sub_levels)
    return [key for key in PAGE_KEYS if key in levels]


def pages_for(db: Session, user: User) -> list[str]:
    """The page keys this person may open (at least one sub-page at view), in sidebar order. An Admin gets all of them."""
    return pages_from(access_for(db, user))


def assigned_ids(db: Session, user_id: uuid.UUID, resource_type: str) -> list[uuid.UUID]:
    return list(
        db.scalars(
            select(ResourceAssignment.resource_id).where(
                ResourceAssignment.user_id == user_id, ResourceAssignment.resource_type == resource_type
            )
        )
    )


def visibility_clause(model, user: User):
    """SQL condition for the records of `model` that `user` may see, inside their tenant. For an Admin: all of them."""
    inside_tenant = model.tenant_id == user.tenant_id
    if user.role == ROLE_ADMIN:
        return inside_tenant
    link = PARENT_LINKS.get(model.__tablename__)
    if link is not None:  # a child row: visible only if its parent is
        fk_column, parent_table = link
        parent = _model_for_table(parent_table)
        # .correlate(None): an enclosing query may also join this parent table (calls join agents); the sub-query
        # must stay independent instead of silently merging with it.
        visible_parents = select(parent.id).where(visibility_clause(parent, user)).correlate(None)
        return inside_tenant & getattr(model, fk_column).in_(visible_parents)
    resource_type = RESOURCE_TYPE_BY_TABLE.get(model.__tablename__)
    if resource_type is None:
        raise ValueError(f"{model.__tablename__} is neither an assignable record table nor a child of one")
    assigned = (
        select(ResourceAssignment.resource_id)
        .where(ResourceAssignment.user_id == user.id, ResourceAssignment.resource_type == resource_type)
        .correlate(None)
    )
    mine_or_assigned = [model.id.in_(assigned)]
    if hasattr(model, "created_by_user_id"):
        mine_or_assigned.append(model.created_by_user_id == user.id)
    return inside_tenant & or_(*mine_or_assigned)
