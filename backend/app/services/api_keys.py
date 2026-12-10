"""API keys for the public /api/v1 API: creating, verifying and enforcing them.

Keys are `vops_live_` + 32 random bytes. Only a SHA-256 hash is stored — fine for a key that is itself
long and random (no password-style stretching needed), and it lets a request be matched with one indexed
lookup. The full key is returned exactly once, at creation.
"""

import hashlib
import uuid
from dataclasses import dataclass
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.api_key import ApiKey
from app.services import audit
from app.tenant_guard import bind_session

logger = logging.getLogger("api_keys")

KEY_PREFIX = "vops_live_"
VISIBLE_CHARS = 4  # characters of the random part kept visible in the list ("vops_live_a1B2")
LAST_USED_THROTTLE = timedelta(seconds=60)  # don't write a row update on every single request

# What a key may be allowed to do. `available=False` scopes are shown in the UI but can't be granted yet —
# there is no real Campaign module behind write:campaigns, so granting it would be a lie.
SCOPES: dict[str, dict] = {
    "read:calls": {"label": "Read Calls", "description": "List calls and read one call's detail, transcript and evaluation.", "available": True},
    "read:contacts": {"label": "Read Contacts", "description": "List and look up contacts, including consent and DND status.", "available": True},
    "read:agents": {"label": "Read Agents", "description": "List agents and their status (never prompts or provider settings).", "available": True},
    "write:agents": {"label": "Write Agents", "description": "Change an agent's status (draft / active / paused).", "available": True},
    "read:compliance": {"label": "Read Compliance", "description": "List calls that carry QA breach tags.", "available": True},
    "write:calls": {"label": "Place Calls", "description": "Start one outbound call to one number with a chosen agent.", "available": True},
    "write:campaigns": {"label": "Write Campaigns", "description": "Not available yet — there is no campaign module.", "available": False},
}


def available_scopes() -> list[str]:
    return [s for s, meta in SCOPES.items() if meta["available"]]


def generate_key() -> str:
    return KEY_PREFIX + secrets.token_urlsafe(32)


def hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def visible_prefix(raw: str) -> str:
    return raw[: len(KEY_PREFIX) + VISIBLE_CHARS]


def create_key(db: Session, *, name: str, scopes: list[str], created_by: str) -> tuple[ApiKey, str]:
    """Returns (row, full key). The full key exists only in this return value."""
    raw = generate_key()
    row = ApiKey(name=name, key_prefix=visible_prefix(raw), key_hash=hash_key(raw), scopes=sorted(set(scopes)), created_by=created_by)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row, raw


def extract_key(authorization: str | None, x_api_key: str | None) -> str | None:
    """`Authorization: Bearer <key>` (preferred) or `X-API-Key: <key>`."""
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() == "bearer" and token.strip():
            return token.strip()
    return x_api_key.strip() if x_api_key and x_api_key.strip() else None


def find_active_key(db: Session, raw: str) -> ApiKey | None:
    row = db.scalar(select(ApiKey).where(ApiKey.key_hash == hash_key(raw)))
    return row if row is not None and not row.is_revoked else None


_STATUS_TO_OUTCOME = {"ok": "success", "denied": "refused", "error": "failure"}
_ACTION_CHARS = re.compile(r"[^a-z0-9_.]+")


def write_audit(
    db: Session, *, actor_type: str, actor_id: str | None, label: str, action: str, status: str = "ok", detail: str | None = None, ip: str | None = None
) -> None:
    """One row in the application audit log (`app_audit_log`, app/services/audit.py) for a public-API request or an MCP tool call.
    Added to the current transaction (the caller commits). Never raises into a request: the row is added inside a savepoint, so a
    problem with the audit table loses only this row.

    What is stored (the old `api_audit_log` columns map onto the new ones):
      actor_type   api_key or mcp (anything else is filed as system)
      actor_label  the key's or the connection's name, as before
      action       api.call for a public-API request (the route template, never the real path, is in `route`); mcp.<tool> for a tool
      status       ok -> success, denied -> refused, error -> failure
      detail       -> reason (at most 200 characters)
      ip           stored masked (audit.mask_ip)
      key / connection id -> entity_id
    The company is the one the session is bound to (set right after the key or connection was found)."""
    if not audit.ENABLED:
        return
    try:
        kind = actor_type if actor_type in ("api_key", "mcp") else "system"
        if kind == "mcp":
            tool = _ACTION_CHARS.sub("_", action.strip().lower()).strip("_.") or "call"
            new_action, entity_type, extra = f"mcp.{tool}", "mcp_connection", {"route": None}  # a tool call has no route of its own
        else:
            new_action, entity_type, extra = "api.call", "api_key", {}  # the route template comes from the request
        row = audit.build_row(
            new_action, tenant_id=db.info.get("tenant_id"), actor_type=kind, actor_label=label, outcome=_STATUS_TO_OUTCOME.get(status, "success"),
            reason=detail, entity_type=entity_type, entity_id=actor_id, **extra,
        )
        if ip:
            row.source_ip = audit.mask_ip(ip) or row.source_ip
        with db.begin_nested():
            db.add(row)
            db.flush()
    except Exception:
        logger.exception("AUDIT_WRITE_FAILED action=%s", action)


def _authorise(request: Request, db: Session, raw: str, scope: str) -> ApiKey:
    """The key `raw` must exist, be unrevoked and include `scope` (401 unknown/revoked, 403 missing scope). Audits the
    request (and a scope refusal) and keeps `last_used_at` current."""
    key = find_active_key(db, raw)
    if key is None:
        raise HTTPException(status_code=401, detail="Invalid or revoked API key.", headers={"WWW-Authenticate": "Bearer"})
    bind_session(db, key.tenant_id)  # from here on the request reads and creates only this key's tenant (app/tenant_guard.py)

    ip = request.client.host if request.client else None
    action = f"{request.method} {request.url.path}"
    if scope not in (key.scopes or []):
        write_audit(db, actor_type="api_key", actor_id=str(key.id), label=key.name, action=action, status="denied", detail=f"missing scope {scope}", ip=ip)
        db.commit()
        raise HTTPException(status_code=403, detail=f"This API key doesn't have the '{scope}' scope.")

    now = datetime.now(timezone.utc)
    if key.last_used_at is None or now - key.last_used_at >= LAST_USED_THROTTLE:
        key.last_used_at = now
    write_audit(db, actor_type="api_key", actor_id=str(key.id), label=key.name, action=action, ip=ip)
    db.commit()
    return key


def require_scope(scope: str):
    """FastAPI dependency: the request must carry a valid, unrevoked key that includes `scope`.
    401 = no/unknown/revoked key; 403 = a real key that lacks this scope. Every authorised request (and
    every scope refusal) is written to the audit log, and `last_used_at` is kept current."""

    def dependency(
        request: Request,
        db: Session = Depends(get_db),
        authorization: str | None = Header(default=None),
        x_api_key: str | None = Header(default=None),
    ) -> ApiKey:
        raw = extract_key(authorization, x_api_key)
        if not raw:
            raise HTTPException(
                status_code=401, detail="Missing API key. Send it as 'Authorization: Bearer <key>'.", headers={"WWW-Authenticate": "Bearer"}
            )
        return _authorise(request, db, raw, scope)

    dependency.required_scope = scope  # lets a test prove every /api/v1 route is guarded, and by which scope
    return dependency


CALL_SCOPE = "write:calls"


@dataclass(frozen=True)
class CallCaller:
    """Who is placing a call through the older internal route: the tenant it acts in, and the signed-in user (None for an
    API key, which acts in its own tenant with no user)."""

    tenant_id: uuid.UUID
    user_id: uuid.UUID | None = None


def require_call_access(
    request: Request,
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None),
) -> CallCaller:
    """For the older internal call route: allow EITHER an API key with `write:calls` OR a logged-in user's access token.
    Anything else is 401. (A key is recognised by its `vops_live_` prefix; every other bearer token is checked as a login
    token.) Returns who it is, with the tenant they act in."""
    raw = extract_key(authorization, x_api_key)
    if not raw:
        raise HTTPException(
            status_code=401,
            detail="Not authenticated. Send 'Authorization: Bearer <login token or API key with write:calls>'.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if raw.startswith(KEY_PREFIX):
        key = _authorise(request, db, raw, CALL_SCOPE)
        return CallCaller(tenant_id=key.tenant_id)
    from fastapi.security import HTTPAuthorizationCredentials

    from app.services import auth  # imported here so this module never depends on the login module at import time

    user = auth.get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=raw), db)  # raises 401 if not valid
    return CallCaller(tenant_id=user.tenant_id, user_id=user.id)
