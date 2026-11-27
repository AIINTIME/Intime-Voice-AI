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
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from fastapi import Depends, HTTPException, Request
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.tenant_guard import bind_session
from app.models.catalogue import LEVEL_EDIT, LEVEL_VIEW, PAGE_KEYS, effective_levels, level_at_least
from app.models.tenant import Tenant
from app.models.user import ROLE_ADMIN, User
from app.services import access
from app.services.auth import get_current_user

NO_ACCESS = "Access not granted."


@dataclass(frozen=True)
class Context:
    user: User
    tenant: Tenant
    pages: frozenset[str]  # the page keys the caller may open (at least one sub-page at view)
    # What the caller may do, per sub-page AND per page: {key: "view" | "edit"}. A page's level is the best of its sub-pages.
    levels: Mapping[str, str] = field(default_factory=dict)

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.tenant.id

    @property
    def is_admin(self) -> bool:
        return self.user.role == ROLE_ADMIN

    def allows(self, key: str, need: str = LEVEL_VIEW) -> bool:
        """True if the caller has at least `need` ("view" or "edit") on this page or sub-page. An Admin always does."""
        return level_at_least(self.levels.get(key), need)


def context_for_user(db: Session, user: User) -> Context:
    """The tenancy Context for `user` on `db`, and binds `db` to their tenant. get_context is this for the signed-in
    request; the outbound-call route uses it directly because it opens its own sessions."""
    tenant = db.get(Tenant, user.tenant_id)
    if tenant is None:  # cannot happen (get_current_user checked), but never guess
        raise HTTPException(status_code=401, detail="Not authenticated.")
    # From here on this request's session only sees, and only creates, records of this tenant (app/tenant_guard.py).
    bind_session(db, tenant.id, user.id)
    levels = effective_levels(access.access_for(db, user))
    return Context(user=user, tenant=tenant, pages=frozenset(k for k in PAGE_KEYS if k in levels), levels=levels)


def get_context(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Context:
    return context_for_user(db, user)


# ---- page and level checks ----------------------------------------------------------------------------------------------
#
# A gate names pages or sub-pages (app/models/catalogue.py). A page key means "any of its sub-pages". What level the
# request needs depends on the HTTP method: reading (GET) needs View, everything else needs Edit. Edit includes View.
# The exceptions are POST routes that only READ (search, preview, validate): View is enough for them. Anything that places
# a call, spends money or contacts an outside system is a normal POST and needs Edit.

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def _is_dry_run(request: Request) -> bool:
    return request.query_params.get("dry_run", "").lower() in ("1", "true", "yes", "on")


# end of the route path -> None (always read-only) or a test on the request (read-only only when it passes).
# tests/test_access_levels.py checks that every entry still matches a real route.
READ_LIKE_POSTS: dict[str, Any] = {
    "/retrieve": None,  # knowledge base search
    "/csv-preview": None,  # campaign audience: CSV preview
    "/preview-audience": None,  # campaign audience: count
    "/bulk-validate": None,  # bulk call: check the numbers
    "/score-leads": _is_dry_run,  # lead scoring: only the dry run (just counts) is read-only
}


def level_needed(request: Request) -> str:
    """The level this request needs: View for reads, Edit for everything that changes or triggers something."""
    if request.method in SAFE_METHODS:
        return LEVEL_VIEW
    if request.method == "POST":
        route = request.scope.get("route")
        path = getattr(route, "path", None) or request.url.path
        for suffix, test in READ_LIKE_POSTS.items():
            if path.endswith(suffix) and (test is None or test(request)):
                return LEVEL_VIEW
    return LEVEL_EDIT


def require_access(read: tuple[str, ...] | list[str], write: tuple[str, ...] | list[str] | None = None):
    """Dependency factory. `read` are the pages or sub-pages that may READ this route (any one is enough); `write` are
    the ones that may change things (any one at Edit); `write` defaults to `read`. An Admin always passes."""
    read_keys = tuple(read)
    write_keys = read_keys if write is None else tuple(write)

    def dependency(request: Request, ctx: Context = Depends(get_context)) -> Context:
        need = level_needed(request)
        keys = read_keys if need == LEVEL_VIEW else write_keys
        if not any(ctx.allows(key, need) for key in keys):
            raise HTTPException(status_code=403, detail=NO_ACCESS)
        return ctx

    return dependency


def require_page(page_key: str):
    """Dependency factory: the caller needs this page (or sub-page): View to read it, Edit to change it."""
    return require_access((page_key,))


def require_any_page(*page_keys: str):
    """Dependency factory: the caller needs at least one of these pages or sub-pages. For reference data that several
    screens need (the agent list feeds the Telephony, Dashboard and Campaigns pages, for example). It still only
    returns what the caller may see: a User is never shown records that were not assigned to them."""
    return require_access(page_keys)


def require_admin(ctx: Context = Depends(get_context)) -> Context:
    if not ctx.is_admin:
        raise HTTPException(status_code=403, detail="Only an Admin can do that.")
    return ctx


def require_admin_page(*keys: str):
    """Dependency factory for Admin-only screens: an Admin, AND the company has at least one of these pages or sub-pages
    (the platform switches pages on per company). An Admin of a company that does not have the page gets 403 like anyone
    else: being an Admin never opens a page the company does not have. Reading needs View, changing needs Edit."""

    def dependency(request: Request, ctx: Context = Depends(require_admin)) -> Context:
        need = level_needed(request)
        if not any(ctx.allows(key, need) for key in keys):
            raise HTTPException(status_code=403, detail=NO_ACCESS)
        return ctx

    return dependency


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
