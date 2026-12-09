"""The audit entry for a refused change (ISO 27001): who tried what, where, when.

One row in `api_audit_log` (the table the Developers > Audit Logs tab already reads), with actor_type "user":
  tenant     the company (stamped by the session guard, app/tenant_guard.py)
  actor_id   the person's id (an opaque id, no name, email or phone)
  actor_label  the role only ("admin" or "user")
  action     the key that refused it, for example agent_studio.agents.action.new_agent
  detail     the stable code and the route, for example "access_view_only DELETE /api/agents/{agent_id}"
  ts         the time (database default)
No request body, no token, no IP address, no ids from the URL (the route is the template, not the real path).

What is written (OWASP logging guidance: record access control failures, and keep the log usable):
  a refused change (POST, PUT, PATCH, DELETE)   always one row
  a refused read (GET, HEAD, OPTIONS)           at most one row per person, key and route in READ_WINDOW_SECONDS, per server
                                                process. An open tab or a script that retries cannot flood the log.
The 403 answer is the same either way.

Writing it can never change the answer: a failure is logged and the caller still gets its 403."""

import logging
import threading
import time

from app.services import audit

logger = logging.getLogger("access")

READ_WINDOW_SECONDS = 15 * 60
_READ_TABLE_LIMIT = 5000  # entries kept; the table is cleared when it fills, so memory stays small
_READ_METHODS = {"GET", "HEAD", "OPTIONS"}
_last_read_row: dict[tuple[str, str, str], float] = {}
_lock = threading.Lock()


def _read_row_due(actor: str, key: str, route: str) -> bool:
    """True when no row was written for this person, key and route in the last window (and notes this one)."""
    now = time.monotonic()
    entry = (actor, key, route)
    with _lock:
        last = _last_read_row.get(entry)
        if last is not None and now - last < READ_WINDOW_SECONDS:
            return False
        if len(_last_read_row) >= _READ_TABLE_LIMIT:
            _last_read_row.clear()
        _last_read_row[entry] = now
        return True


def record_denied(ctx, key: str, code: str) -> None:
    """Add one 'denied' row and commit it. `ctx` is the tenancy Context of the request; a context without a database session
    (some unit tests build one by hand) records nothing."""
    db = getattr(ctx, "db", None)
    if db is None:
        return
    route = getattr(ctx, "route", "") or ""
    method = route.split(" ", 1)[0].upper()
    if method in _READ_METHODS and not _read_row_due(str(ctx.user.id), key, route):
        return
    # The application audit log (app_audit_log, hash-chained): its own session, so it never touches the request's transaction.
    audit.record_separately(
        "access.denied", tenant_id=getattr(ctx.tenant, "id", None), user=ctx.user, outcome="refused", reason=code,
        entity_type="access_item", entity_id=key, details={"key": key, "code": code},
    )
    # Safe to commit here: every access guard runs before the route changes anything, so only this audit row is pending.
    try:
        from app.services.api_keys import write_audit

        role = str(getattr(getattr(ctx, "user", None), "role", "") or "user").lower()
        write_audit(
            db,
            actor_type="user",
            actor_id=str(ctx.user.id),
            label=role,
            action=key,
            status="denied",
            detail=f"{code} {route}".strip()[:200],
        )
        db.commit()
    except Exception:
        logger.exception("ACCESS_AUDIT_FAILED key=%s code=%s", key, code)
        try:
            db.rollback()
        except Exception:  # the session is unusable, nothing more to do
            pass
