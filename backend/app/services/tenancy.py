"""The tenant-aware pieces every business route will use (Phase 4 attaches them route by route).

    ctx: Context = Depends(get_context)            # who is calling, their tenant, and their pages
    ctx: Context = Depends(require_page("agent_studio"))   # the same, plus a 403 if that page is not switched on
    ctx: Context = Depends(require_any_page("a", "b"))      # 403 unless at least one of those pages is on
    ctx: Context = Depends(require_admin)           # Admin only

    stmt = scope(select(Agent), Agent, ctx)         # only the agents this person may see
    agent = get_scoped(db, Agent, agent_id, ctx)    # None for another tenant's or an unassigned record -> answer 404
    stamp_new(ctx, new_agent)                       # sets tenant_id and created_by_user_id on a record being created

`get_current_user` (app/services/auth.py) has already refused anyone whose tenant is not active.
`get_context` also binds the request's database session to the tenant (app/tenant_guard.py), so even a query that a
route forgot to scope cannot see or create anything in another tenant."""

import uuid
from dataclasses import dataclass
from typing import Any

from fastapi import Depends, HTTPException
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.tenant_guard import bind_session
from app.models.tenant import Tenant
from app.models.user import ROLE_ADMIN, User
from app.services import access
from app.services.auth import get_current_user


@dataclass(frozen=True)
class Context:
    user: User
    tenant: Tenant
    pages: frozenset[str]

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.tenant.id

    @property
    def is_admin(self) -> bool:
        return self.user.role == ROLE_ADMIN


def context_for_user(db: Session, user: User) -> Context:
    """The tenancy Context for `user` on `db`, and binds `db` to their tenant. get_context is this for the signed-in
    request; the outbound-call route uses it directly because it opens its own sessions."""
    tenant = db.get(Tenant, user.tenant_id)
    if tenant is None:  # cannot happen (get_current_user checked), but never guess
        raise HTTPException(status_code=401, detail="Not authenticated.")
    # From here on this request's session only sees, and only creates, records of this tenant (app/tenant_guard.py).
    bind_session(db, tenant.id, user.id)
    return Context(user=user, tenant=tenant, pages=frozenset(access.pages_for(db, user)))


def get_context(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Context:
    return context_for_user(db, user)


def require_page(page_key: str):
    """Dependency factory: the caller must have this page switched on (an Admin always has every page)."""

    def dependency(ctx: Context = Depends(get_context)) -> Context:
        if page_key not in ctx.pages:
            raise HTTPException(status_code=403, detail="You don't have access to this page.")
        return ctx

    return dependency


def require_any_page(*page_keys: str):
    """Dependency factory: the caller must have at least one of these pages. For read-only reference data that several
    screens need (the agent list feeds the Telephony, Dashboard and Campaigns pages, for example). It still only
    returns what the caller may see: a User is never shown records that were not assigned to them."""

    def dependency(ctx: Context = Depends(get_context)) -> Context:
        if not any(key in ctx.pages for key in page_keys):
            raise HTTPException(status_code=403, detail="You don't have access to this page.")
        return ctx

    return dependency


def require_admin(ctx: Context = Depends(get_context)) -> Context:
    if not ctx.is_admin:
        raise HTTPException(status_code=403, detail="Only an Admin can do that.")
    return ctx


def scope(stmt: Select, model, ctx: Context) -> Select:
    """Restrict a SELECT of `model` to what this person may see."""
    return stmt.where(access.visibility_clause(model, ctx.user))


def get_scoped(db: Session, model, record_id: uuid.UUID, ctx: Context):
    """One record by id, only if this person may see it; otherwise None (answer 404, never 403, so a record in
    another tenant looks exactly like one that does not exist)."""
    return db.scalar(scope(select(model).where(model.id == record_id), model, ctx))


def stamp_new(ctx: Context, record: Any) -> Any:
    """Put a record being created in the caller's tenant and remember who created it."""
    record.tenant_id = ctx.tenant_id
    if hasattr(record, "created_by_user_id"):
        record.created_by_user_id = ctx.user.id
    return record
