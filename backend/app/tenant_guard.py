"""A safety net under every route: once a request is tied to a tenant, the database session itself refuses to see or
create anything outside it.

How it works
  `get_context` (app/services/tenancy.py) stores the caller's tenant and user on the request's session:
      db.info["tenant_id"], db.info["actor_user_id"]
  From then on, for that session only:
    * READ / UPDATE / DELETE: every ORM statement that touches a table with a `tenant_id` column gets
      `AND tenant_id = <that tenant>` added (SQLAlchemy `with_loader_criteria`). That covers `db.get(...)`, selects,
      joins, sub-queries, counts, bulk updates and deletes, and relationship loads, so a lookup that a route forgot to
      scope still cannot cross tenants.
    * CREATE: a new record with no `tenant_id` gets the caller's; a record that names a DIFFERENT tenant is an error.
      A new record on a table with `created_by_user_id` and no creator gets the caller's.
  Sessions without these keys (background jobs, the voice worker, login before the tenant is known, API-key and MCP
  access) are not touched: they behave exactly as before.

What it does NOT do: it knows nothing about Users. Which pages and which assigned records a User may see is decided
per route with `require_page`, `scope` and `get_scoped` (app/services/tenancy.py).

Limits to remember
  * Raw SQL (`text(...)`) and Core statements on a bare Table are not ORM statements and are NOT filtered.
  * A record already in the session's identity map is returned without a query, so it is not re-checked.
"""

import uuid
from contextlib import contextmanager

from sqlalchemy import event
from sqlalchemy.orm import Session, with_loader_criteria

from app.database import Base

TENANT_KEY = "tenant_id"
ACTOR_KEY = "actor_user_id"

# For the few queries that must see the whole platform (the concurrent-call cap is one limit on one carrier account):
#     db.query(Call).filter(...).execution_options(**PLATFORM_WIDE).count()
# Use it for COUNTS only. Never load other tenants' rows with it into code that acts on them.
PLATFORM_WIDE = {"skip_tenant_scope": True}

_scoped_classes: list | None = None


def _classes_with_tenant() -> list:
    """Every mapped class that has a tenant_id column, found once (after all models are imported)."""
    global _scoped_classes
    if _scoped_classes is None:
        _scoped_classes = [
            m.class_ for m in Base.registry.mappers if "tenant_id" in m.columns.keys()  # noqa: SIM118
        ]
    return _scoped_classes


def bind_session(session: Session, tenant_id: uuid.UUID, actor_user_id: uuid.UUID | None = None) -> None:
    """Tie `session` to a tenant. Called by get_context; tests and scripts can call it directly."""
    session.info[TENANT_KEY] = tenant_id
    if actor_user_id is not None:
        session.info[ACTOR_KEY] = actor_user_id


def unbind_session(session: Session) -> None:
    """Forget the tenant (for a long-lived session that moves on to the next row)."""
    session.info.pop(TENANT_KEY, None)
    session.info.pop(ACTOR_KEY, None)


@contextmanager
def bound_to(session: Session, tenant_id: uuid.UUID | None, actor_user_id: uuid.UUID | None = None):
    """Bind `session` to a tenant for one unit of work, then put it back exactly as it was.

    Background code (the scheduler, the campaign runner, the voice worker) works through rows of every tenant with one
    session. Wrap the handling of each row in this so that, inside it, everything the code reads stays in that row's tenant
    and everything it creates is stamped with it:

        for sc in due_calls:
            with bound_to(db, sc.tenant_id):
                ...place the call...

    A tenant of None changes nothing (the row predates tenants, or the caller has no tenant)."""
    previous = {key: session.info.get(key) for key in (TENANT_KEY, ACTOR_KEY)}
    if tenant_id is not None:
        bind_session(session, tenant_id, actor_user_id)
    try:
        yield session
    finally:
        for key, value in previous.items():
            if value is None:
                session.info.pop(key, None)
            else:
                session.info[key] = value


@event.listens_for(Session, "do_orm_execute")
def _limit_to_tenant(state) -> None:
    tenant_id = state.session.info.get(TENANT_KEY)
    if tenant_id is None:
        return
    if state.execution_options.get("skip_tenant_scope"):
        return
    if state.is_column_load or state.is_relationship_load:
        return  # the options of the original statement already carry the criteria
    if not (state.is_select or state.is_update or state.is_delete):
        return
    options = [
        with_loader_criteria(cls, lambda c: c.tenant_id == tenant_id, include_aliases=True)
        for cls in _classes_with_tenant()
    ]
    state.statement = state.statement.options(*options)


@event.listens_for(Session, "before_flush")
def _stamp_new_records(session: Session, flush_context, instances) -> None:
    tenant_id = session.info.get(TENANT_KEY)
    if tenant_id is None:
        return
    actor = session.info.get(ACTOR_KEY)
    scoped = tuple(_classes_with_tenant())
    for obj in session.new:
        if not isinstance(obj, scoped):
            continue
        if obj.tenant_id is None:
            obj.tenant_id = tenant_id
        elif obj.tenant_id != tenant_id:
            raise PermissionError(
                f"Refusing to create a {type(obj).__name__} in another tenant ({obj.tenant_id}) from a request bound to {tenant_id}."
            )
        if actor is not None and hasattr(obj, "created_by_user_id") and obj.created_by_user_id is None:
            obj.created_by_user_id = actor
