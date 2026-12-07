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
from app.models.catalogue import CAP_ITEM_KEYS, CAP_ITEM_NAMES, LEVEL_EDIT, LEVEL_VIEW, PAGE_KEYS, effective_levels, level_at_least
from app.models.tenant import Tenant
from app.models.user import ROLE_ADMIN, User
from app.services import access
from app.services.access_audit import record_denied
from app.services.auth import get_current_user

NO_ACCESS = "Access not granted."

# The stable codes of a refusal caused by the levels (the `code` next to `detail` in the 403 body). The text of `detail` can be
# reworded; the screen and the tests rely on the code.
CODE_VIEW_ONLY = "access_view_only"  # the page, sub-page, tab or button is at View: looking is allowed, changing is not
CODE_MODULE_OFF = "access_module_off"  # the company does not have the page at all
CODE_NOT_GRANTED = "access_not_granted"  # the company has it, but this person was not given it (an Admin gives a User access)


class AccessError(HTTPException):
    """A 403 caused by the access levels. It is an HTTPException, so every existing `except HTTPException` and test still works;
    app/main.py answers it with {"detail": ..., "code": ...}."""

    def __init__(self, detail: str, code: str):
        super().__init__(status_code=403, detail=detail)
        self.code = code


@dataclass(frozen=True)
class Context:
    user: User
    tenant: Tenant
    pages: frozenset[str]  # the page keys the caller may open (at least one sub-page at view)
    # What the caller may do, per sub-page AND per page: {key: "view" | "edit"}. A page's level is the best of its sub-pages.
    levels: Mapping[str, str] = field(default_factory=dict)
    # The tabs and buttons the platform lowered to View for this company (keys from app/models/catalogue.py::CAP_ITEMS). It applies to
    # everyone in the company, the Admin included. A sub-page at View is already in `levels`.
    caps: frozenset[str] = frozenset()
    # What the company has, per page and sub-page ({key: "view" | "edit"}), before anything an Admin gave this person. A key missing
    # here means the page is off for the whole company (access_module_off).
    company: Mapping[str, str] = field(default_factory=dict)
    # The request's session and route, kept only to write the audit entry of a refusal (app/services/access_audit.py).
    db: Any = field(default=None, repr=False, compare=False)
    route: str = ""

    @property
    def tenant_id(self) -> uuid.UUID:
        return self.tenant.id

    @property
    def is_admin(self) -> bool:
        return self.user.role == ROLE_ADMIN

    def allows(self, key: str, need: str = LEVEL_VIEW) -> bool:
        """True if the caller has at least `need` ("view" or "edit") on this page or sub-page. An Admin always does."""
        return level_at_least(self.levels.get(key), need)

    def is_view_only(self, key: str) -> bool:
        """True if the platform lowered this tab or button to View for the company."""
        return key in self.caps


def context_for_user(db: Session, user: User, route: str = "") -> Context:
    """The tenancy Context for `user` on `db`, and binds `db` to their tenant. get_context is this for the signed-in
    request; the outbound-call route uses it directly because it opens its own sessions. The company's levels and caps are read
    once here and shared by everything below (one request, one read)."""
    tenant = db.get(Tenant, user.tenant_id)
    if tenant is None:  # cannot happen (get_current_user checked), but never guess
        raise HTTPException(status_code=401, detail="Not authenticated.")
    # From here on this request's session only sees, and only creates, records of this tenant (app/tenant_guard.py).
    bind_session(db, tenant.id, user.id)
    all_caps = access.company_caps(db, tenant.id)
    company = access.company_levels(db, tenant.id, caps=all_caps)
    levels = effective_levels(access.access_for(db, user, company=company))
    return Context(
        user=user,
        tenant=tenant,
        pages=frozenset(k for k in PAGE_KEYS if k in levels),
        levels=levels,
        caps=frozenset(k for k in all_caps if k in CAP_ITEM_KEYS),
        company=effective_levels(company),
        db=db,
        route=route,
    )


def _route_label(request: Request) -> str:
    """'DELETE /api/agents/{agent_id}': the method and the route template (never the real path, which holds ids)."""
    route = request.scope.get("route")
    return f"{request.method} {getattr(route, 'path', None) or request.url.path}"


def get_context(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Context:
    return context_for_user(db, user, route=_route_label(request))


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
            raise refusal(ctx, keys, need)
        return ctx

    return dependency


def refusal(ctx: Context, keys, need: str) -> AccessError:
    """The 403 for a person who does not have `need` on any of these pages or sub-pages, with its stable code, and the audit entry.
    View only: the page is open but only at View, and the request changes something. Module off: the company does not have the
    page. Otherwise the company has it and this person was not given it. The text stays "Access not granted." as before."""
    keys = tuple(keys)
    if need == LEVEL_EDIT and any(ctx.levels.get(key) == LEVEL_VIEW for key in keys):
        code = CODE_VIEW_ONLY
    elif not any(key in ctx.company for key in keys):
        code = CODE_MODULE_OFF
    else:
        code = CODE_NOT_GRANTED
    record_denied(ctx, keys[0] if keys else "unknown", code)
    return AccessError(NO_ACCESS, code)


def require_page(page_key: str):
    """Dependency factory: the caller needs this page (or sub-page): View to read it, Edit to change it."""
    return require_access((page_key,))


def require_any_page(*page_keys: str):
    """Dependency factory: the caller needs at least one of these pages or sub-pages. For reference data that several
    screens need (the agent list feeds the Telephony, Dashboard and Campaigns pages, for example). It still only
    returns what the caller may see: a User is never shown records that were not assigned to them."""
    return require_access(page_keys)


def view_only_detail(keys) -> str:
    """The message for a refused change to tabs or buttons the platform set to View: names them."""
    names = [CAP_ITEM_NAMES.get(k, k) for k in sorted(keys)]
    return f"{', '.join(names)} {'is' if len(names) == 1 else 'are'} set to View only for your organization."


def require_item_edit(ctx: Context, *keys: str) -> None:
    """403 if the platform lowered any of these tabs or buttons to View for the company. Call it in a route that changes or runs
    what the item controls; the sub-page gate (`require_page`) has already checked the sub-page level."""
    blocked = [k for k in keys if ctx.is_view_only(k)]
    if blocked:
        record_denied(ctx, sorted(blocked)[0], CODE_VIEW_ONLY)
        raise AccessError(view_only_detail(blocked), CODE_VIEW_ONLY)


def require_item(*keys: str):
    """Dependency factory for one route: the same check as `require_item_edit`, put on the route as
    `dependencies=[Depends(require_item(ACTION_NEW_TOOL))]`. It runs after the page gate of the router (a page that is off, or a
    sub-page at View, answers first). `item_keys` is read by tests/test_agent_studio_item_caps.py, which fails if a key in the
    catalogue has no route that checks it."""

    def dependency(ctx: Context = Depends(get_context)) -> Context:
        require_item_edit(ctx, *keys)
        return ctx

    dependency.item_keys = keys  # type: ignore[attr-defined]
    return dependency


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
            raise refusal(ctx, keys, need)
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
