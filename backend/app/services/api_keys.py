"""API keys for the public /api/v1 API: creating, verifying and enforcing them.

Keys are `vops_live_` + 32 random bytes. Only a SHA-256 hash is stored — fine for a key that is itself
long and random (no password-style stretching needed), and it lets a request be matched with one indexed
lookup. The full key is returned exactly once, at creation.
"""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.api_key import ApiAuditLog, ApiKey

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


def write_audit(
    db: Session, *, actor_type: str, actor_id: str | None, label: str, action: str, status: str = "ok", detail: str | None = None, ip: str | None = None
) -> None:
    """Adds an audit row to the current transaction (caller commits). Never raises into a request."""
    try:
        db.add(ApiAuditLog(actor_type=actor_type, actor_id=actor_id, actor_label=label, action=action, status=status, detail=detail, ip=ip))
    except Exception:
        logger.exception("AUDIT_WRITE_FAILED action=%s", action)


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
        key = find_active_key(db, raw)
        if key is None:
            raise HTTPException(status_code=401, detail="Invalid or revoked API key.", headers={"WWW-Authenticate": "Bearer"})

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

    dependency.required_scope = scope  # lets a test prove every /api/v1 route is guarded, and by which scope
    return dependency
