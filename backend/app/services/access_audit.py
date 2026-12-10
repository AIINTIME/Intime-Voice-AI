"""The audit entry for a refused change (ISO 27001): who tried what, where, when.

One row in `app_audit_log` (app/services/audit.py; the Account > Audit Logs screen reads it), action `access.denied`, outcome `refused`:
  tenant     the company
  actor      the person (id, email, role), from the login
  reason     the stable code, for example access_view_only
  entity     the key that refused it, for example agent_studio.agents.action.new_agent
  route      the method and the route template, never the real path (which holds ids)
  IP         the network only (the last part is masked), the browser and the request id
No request body and no token. Until 2026-12-10 this wrote to `api_audit_log` (the Developers > Audit Logs tab); that table is now frozen.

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
    """Write one 'access.denied' row. `ctx` is the tenancy Context of the request; a context without a database session
    (some unit tests build one by hand) records nothing."""
    db = getattr(ctx, "db", None)
    if db is None:
        return
    route = getattr(ctx, "route", "") or ""
    method = route.split(" ", 1)[0].upper()
    if method in _READ_METHODS and not _read_row_due(str(ctx.user.id), key, route):
        return
    # One row in the application audit log (app_audit_log, hash chained), in its own session and commit: it never touches the request's
    # transaction, and a problem with it never changes the 403. The company, the person, the route template, the IP (masked), the
    # browser and the request id come from the login and the request itself.
    audit.record_separately(
        "access.denied", tenant_id=getattr(ctx.tenant, "id", None), user=ctx.user, outcome="refused", reason=code,
        entity_type="access_item", entity_id=key, details={"key": key, "code": code},
    )
