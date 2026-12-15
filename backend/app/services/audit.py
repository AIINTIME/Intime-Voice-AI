"""Writes the application audit log (`app_audit_log`, model app/models/app_audit_log.py, migration d4e0a6c3f257).

Two ways to write a row, and when to use which:

  record(db, action, ...)            adds the row to the CALLER'S session, in the caller's transaction. Use it for anything that changes
                                     data: the change and its audit row commit together or not at all. If the audit insert fails, the
                                     change fails too (fail closed). Call it last, right before `db.commit()`: on PostgreSQL the insert
                                     takes the company's chain lock, and it is held until the commit.
  record_separately(action, ...)     writes the row in its OWN session and commit, and never raises. Use it for a refusal, a sign-in or
                                     anything else where nothing changed (fail open: the answer to the caller never depends on it).

Both read where and how the request came in (request id, IP address, browser, route) from the request itself, through the
middleware below, so a router passes only what it knows: the action, who, what and the outcome.

Rules (ISO/IEC 27002:2022 control 8.15, and the DPDP Act):
  * `action` is dotted, lower case: <category>.<what>, for example retention.changed, user.created, auth.login_failed.
    The first part is the category.
  * `details` holds field names and non-secret before and after values. Never a request body, password, token, API key or provider
    key: `clean_details` hides keys that look like one and shortens long text, but the writer is still responsible for what it passes.
  * The IP address is stored masked (`mask_ip`): the network, never the full address.
  * The company, the actor and the time are never taken from the request body. The time is the database clock (a trigger sets it).
"""

import contextvars
import ipaddress
import json
import logging
import os
import re
import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from app.models.app_audit_log import AppAuditLog

logger = logging.getLogger("audit")

# Switched off only by the unit tests (tests/conftest.py), which run on a database that has no such table. There is no setting for it:
# a deployment cannot turn the audit log off by configuration.
ENABLED = True

ACTION_RE = re.compile(r"^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$")
OUTCOMES = ("success", "refused", "failure")
ACTOR_TYPES = ("user", "api_key", "mcp", "system")

MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
# Requests the middleware does not log by itself: the public API and MCP write their own rows (services/api_keys.py::write_audit, to
# this same table, as api.call and mcp.<tool>), and a token refresh happens every few minutes without anyone doing anything.
SKIPPED_PREFIXES = ("/api/v1/", "/mcp")
SKIPPED_PATHS = frozenset({"/api/auth/refresh"})

_SECRET_WORDS = (
    "password", "passwd", "secret", "token", "api_key", "apikey", "authorization", "credential", "otp", "private_key",
    "access_key", "cookie", "pin",
)
_MAX_TEXT = 300
_MAX_ITEMS = 50
_MAX_DEPTH = 4
_MAX_DETAILS_BYTES = 8000


@dataclass
class RequestInfo:
    """What the middleware knows about the request in flight. Shared by reference, so code that runs later in the same request (a
    dependency that finds out who is signed in) fills the actor in and the middleware sees it after the answer."""

    request_id: uuid.UUID
    ip: str | None
    user_agent: str | None
    method: str
    path: str
    scope: dict = field(default_factory=dict, repr=False)
    user_id: uuid.UUID | None = None
    email: str | None = None
    role: str | None = None
    tenant_id: uuid.UUID | None = None
    wrote: int = 0  # audit rows already written in this request (the middleware adds none of its own when a router wrote one)

    @property
    def route(self) -> str:
        """'DELETE /api/agents/{agent_id}': the method and the route template, never the real path (which holds ids)."""
        route = self.scope.get("route") if self.scope else None
        template = getattr(route, "path", None)
        return f"{self.method} {template}" if template else f"{self.method} (unmatched)"


_current: contextvars.ContextVar[RequestInfo | None] = contextvars.ContextVar("audit_request_info", default=None)


def current() -> RequestInfo | None:
    return _current.get()


def note_actor(user) -> None:
    """Called once the request knows who is signed in. A later call (the same request) overwrites the earlier one."""
    info = _current.get()
    if info is None or user is None:
        return
    info.user_id = user.id
    info.email = user.email
    info.role = user.role
    info.tenant_id = user.tenant_id


def valid_ip(value: str | None) -> str | None:
    """The address if it is one, else None: the column is an `inet` and one bad X-Forwarded-For value must not fail a request."""
    if not value:
        return None
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        return None


def mask_ip(value: str | None) -> str | None:
    """The address as it is STORED: its network, not the person's own address (data minimisation, DPDP). IPv4 keeps the first two
    numbers and the last two (up to six digits) are zeroed: 203.0.113.9 is stored as 203.0.0.0/16. IPv6 keeps the first 48 bits.
    That still says which provider or office a request came from, which is what an investigation needs, without naming a device.
    None for anything that is not an address."""
    clean = valid_ip(value)
    if clean is None:
        return None
    address = ipaddress.ip_address(clean)
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    prefix = 16 if address.version == 4 else 48
    return str(ipaddress.ip_network(f"{address}/{prefix}", strict=False))


def clean_details(details: Any, _depth: int = 0) -> Any:
    """A copy that is safe to store: secret-looking keys are hidden, long text is cut, big lists are cut, odd types become text."""
    if details is None:
        return None
    if _depth == 0:
        cleaned = clean_details(details, 1)
        try:
            size = len(json.dumps(cleaned, default=str))
        except (TypeError, ValueError):
            size = _MAX_DETAILS_BYTES + 1
        if size > _MAX_DETAILS_BYTES:
            keys = sorted(cleaned) if isinstance(cleaned, dict) else []
            return {"truncated": True, "keys": keys[:_MAX_ITEMS]}
        return cleaned
    if _depth > _MAX_DEPTH:
        return "[nested]"
    if isinstance(details, dict):
        out = {}
        for key, value in list(details.items())[:_MAX_ITEMS]:
            name = str(key)
            lowered = name.lower()
            out[name] = "[hidden]" if any(word in lowered for word in _SECRET_WORDS) else clean_details(value, _depth + 1)
        return out
    if isinstance(details, (list, tuple, set, frozenset)):
        items = list(details)
        cut = [clean_details(item, _depth + 1) for item in items[:_MAX_ITEMS]]
        return cut + [f"... {len(items) - _MAX_ITEMS} more"] if len(items) > _MAX_ITEMS else cut
    if isinstance(details, bool) or details is None or isinstance(details, (int, float)):
        return details
    text = str(details)
    return text if len(text) <= _MAX_TEXT else text[: _MAX_TEXT - 1] + "…"


def _category_of(action: str) -> str:
    return action.split(".", 1)[0]


_REQUEST_ROUTE = object()  # "take the route from the request" (the default); None stores no route


def build_row(
    action: str,
    *,
    tenant_id: uuid.UUID | None = None,
    user=None,
    actor_type: str = "user",
    actor_label: str | None = None,
    outcome: str = "success",
    reason: str | None = None,
    entity_type: str | None = None,
    entity_id: Any = None,
    details: Any = None,
    category: str | None = None,
    route=_REQUEST_ROUTE,
) -> AppAuditLog:
    """The row, not yet added to a session. Raises ValueError for a malformed action, outcome or actor type: that is a bug in the
    caller, and the unit tests catch it long before a user does."""
    if not ACTION_RE.match(action or ""):
        raise ValueError(f"audit action must look like 'category.what': {action!r}")
    if outcome not in OUTCOMES:
        raise ValueError(f"audit outcome must be one of {OUTCOMES}: {outcome!r}")
    if actor_type not in ACTOR_TYPES:
        raise ValueError(f"audit actor type must be one of {ACTOR_TYPES}: {actor_type!r}")
    info = _current.get()
    actor_id = getattr(user, "id", None) or (info.user_id if info else None)
    email = getattr(user, "email", None) or (info.email if info and user is None else None)
    role = getattr(user, "role", None) or (info.role if info and user is None else None)
    company = tenant_id or getattr(user, "tenant_id", None) or (info.tenant_id if info and user is None else None)
    return AppAuditLog(
        tenant_id=company,
        actor_user_id=actor_id if actor_type == "user" else None,
        actor_email=(email or None) and email[:320],
        actor_role=role,
        actor_type=actor_type,
        actor_label=(actor_label or None) and actor_label[:120],
        action=action,
        category=category or _category_of(action),
        outcome=outcome,
        reason=(reason or None) and reason[:200],
        entity_type=entity_type,
        entity_id=None if entity_id is None else str(entity_id)[:64],
        details=clean_details(details),
        source_ip=mask_ip(info.ip) if info else None,
        user_agent=(info.user_agent or None) and info.user_agent[:256] if info else None,
        request_id=info.request_id if info else None,
        route=(info.route[:200] if info else None) if route is _REQUEST_ROUTE else ((route or None) and str(route)[:200]),
        app_version=(os.environ.get("APP_VERSION") or None) and os.environ["APP_VERSION"][:32],
    )


def record(db: Session, action: str, **fields) -> AppAuditLog | None:
    """Add one audit row to `db`'s current transaction and flush it. Fail closed: if the insert fails, this raises and the change
    it describes must not be committed. See the module docstring for the arguments (`build_row`). Returns None when auditing is off."""
    if not ENABLED:
        return None
    row = build_row(action, **fields)
    db.add(row)
    db.flush()
    info = _current.get()
    if info is not None:
        info.wrote += 1
    return row


def _open_session() -> Session:
    from app.database import SessionLocal

    return SessionLocal()


def record_separately(action: str, **fields) -> bool:
    """Write one audit row in its own session and commit it. Never raises: a failure is logged and False returned, so the answer to
    the caller does not depend on the audit table. For refusals, sign-ins and other events where nothing was changed."""
    if not ENABLED:
        return False
    try:
        row = build_row(action, **fields)
    except ValueError:
        logger.exception("AUDIT_BAD_EVENT action=%s", action)
        return False
    db = None
    try:
        db = _open_session()
        db.add(row)
        db.commit()
        info = _current.get()
        if info is not None:
            info.wrote += 1
        return True
    except Exception:
        logger.exception("AUDIT_WRITE_FAILED action=%s outcome=%s", action, fields.get("outcome", "success"))
        if db is not None:
            try:
                db.rollback()
            except Exception:  # the session is unusable, nothing more to do
                pass
        return False
    finally:
        if db is not None:
            db.close()


def outcome_for_status(status: int) -> tuple[str, str | None]:
    """The outcome and reason the middleware records for an HTTP status."""
    if status < 400:
        return "success", None
    if status in (401, 403):
        return "refused", f"http_{status}"
    return "failure", f"http_{status}"


# ---------- the middleware ----------

class AuditMiddleware:
    """Pure ASGI middleware (not BaseHTTPMiddleware, so the context variable reaches the route and the dependencies).

    For every HTTP request it:
      * gives the request an id (also sent back as the X-Request-ID header) and notes the IP address and browser;
      * for a request that changes something (POST, PUT, PATCH, DELETE) from a signed-in person, writes one generic row
        (`api.post` and so on: route, status, outcome) AFTER the answer, unless a router already wrote its own row for the request.
    Rows for the public API (/api/v1) and MCP are not written here; they have their own audit. Writing never changes the answer."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        forwarded = headers.get("x-forwarded-for", "")
        client = scope.get("client")
        ip = valid_ip(forwarded.split(",")[0]) if forwarded else valid_ip(client[0] if client else None)
        info = RequestInfo(
            request_id=uuid.uuid4(),
            ip=ip,
            user_agent=headers.get("user-agent"),
            method=scope.get("method", "GET").upper(),
            path=scope.get("path", ""),
            scope=scope,
        )
        token = _current.set(info)
        status = {"code": 500}

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                status["code"] = message["status"]
                message.setdefault("headers", []).append((b"x-request-id", str(info.request_id).encode()))
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            _current.reset(token)
            await self._record(info, status["code"])

    async def _record(self, info: RequestInfo, status: int) -> None:
        if not ENABLED or info.method not in MUTATING_METHODS or info.wrote or info.user_id is None:
            return
        if info.path in SKIPPED_PATHS or info.path.startswith(SKIPPED_PREFIXES):
            return
        outcome, reason = outcome_for_status(status)
        from starlette.concurrency import run_in_threadpool

        def write() -> None:
            # The context variable is already reset above, so this row carries what the middleware knows, passed in directly.
            _write_generic(info, status, outcome, reason)

        try:
            await run_in_threadpool(write)
        except Exception:  # never let the audit write change the answer
            logger.exception("AUDIT_MIDDLEWARE_FAILED route=%s", info.route)


def _write_generic(info: RequestInfo, status: int, outcome: str, reason: str | None) -> None:
    token = _current.set(info)
    try:
        record_separately(
            f"api.{info.method.lower()}",
            tenant_id=info.tenant_id,
            outcome=outcome,
            reason=reason,
            details={"status": status},
        )
    finally:
        _current.reset(token)
