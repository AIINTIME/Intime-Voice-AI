"""Backend for Developers → API Keys, and the Audit Logs page. These are the management endpoints the UI
calls (same open internal API as the rest of the app — see the plan's note on adding login); the keys
they create protect the separate /api/v1 routes in routers/public_v1.py."""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.api_key import ApiAuditLog, ApiKey
from app.models.app_audit_log import AppAuditLog
from app.schemas.base import CamelModel
from app.services import api_keys as keys
from app.services import audit
from app.services.tenancy import require_admin_page

# Admin only. API keys are not scoped to a tenant yet (Role_update_prd.md, deferred), so a User must never see or make them.
router = APIRouter(prefix="/api/developer", tags=["developer"], dependencies=[Depends(require_admin_page("developers.api_keys"))])


class ApiKeyOut(CamelModel):
    id: uuid.UUID
    name: str
    key_prefix: str
    scopes: list[str]
    created_by: str
    created_at: datetime
    last_used_at: datetime | None
    status: str  # "active" | "revoked"


class ScopeOut(CamelModel):
    value: str
    label: str
    description: str
    available: bool


class ApiKeyListResponse(CamelModel):
    keys: list[ApiKeyOut]
    scopes: list[ScopeOut]


class ApiKeyCreate(CamelModel):
    name: str
    scopes: list[str]
    created_by: str = "Platform admin"  # no user accounts yet; becomes the signed-in user once login exists


class ApiKeyCreated(CamelModel):
    key: ApiKeyOut
    full_key: str  # shown once — only its hash is stored


class AuditEntryOut(CamelModel):
    id: uuid.UUID
    ts: datetime
    actor_type: str
    actor_label: str
    action: str
    status: str
    detail: str | None
    ip: str | None


class AuditLogResponse(CamelModel):
    entries: list[AuditEntryOut]


def _key_out(k: ApiKey) -> ApiKeyOut:
    return ApiKeyOut(
        id=k.id, name=k.name, key_prefix=k.key_prefix, scopes=list(k.scopes or []), created_by=k.created_by,
        created_at=k.created_at, last_used_at=k.last_used_at, status="revoked" if k.is_revoked else "active",
    )


def _scope_catalog() -> list[ScopeOut]:
    return [ScopeOut(value=v, label=m["label"], description=m["description"], available=m["available"]) for v, m in keys.SCOPES.items()]


@router.get("/api-keys", response_model=ApiKeyListResponse)
def list_api_keys(db: Session = Depends(get_db)):
    rows = db.scalars(select(ApiKey).order_by(ApiKey.created_at.desc())).all()
    return ApiKeyListResponse(keys=[_key_out(k) for k in rows], scopes=_scope_catalog())


@router.post("/api-keys", response_model=ApiKeyCreated, status_code=201)
def create_api_key(payload: ApiKeyCreate, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name or len(name) > 100:
        raise HTTPException(status_code=422, detail="Give the key a name (up to 100 characters).")
    if not payload.scopes:
        raise HTTPException(status_code=422, detail="Choose at least one scope.")
    allowed = set(keys.available_scopes())
    bad = [s for s in payload.scopes if s not in allowed]
    if bad:
        raise HTTPException(status_code=422, detail=f"Scope(s) not available: {', '.join(bad)}")

    row, full_key = keys.create_key(db, name=name, scopes=payload.scopes, created_by=(payload.created_by.strip() or "Platform admin")[:100])
    # Never the key itself: its name, visible prefix and scopes only. The signed-in Admin is taken from the request (audit.note_actor).
    audit.record_separately(
        "apikey.created", entity_type="api_key", entity_id=row.id,
        details={"name": row.name, "keyPrefix": row.key_prefix, "scopes": list(row.scopes or [])},
    )
    return ApiKeyCreated(key=_key_out(row), full_key=full_key)


@router.post("/api-keys/{key_id}/revoke", response_model=ApiKeyOut)
def revoke_api_key(key_id: uuid.UUID, db: Session = Depends(get_db)):
    """Permanent: a revoked key can't be reactivated; generate a new one. Idempotent."""
    row = db.get(ApiKey, key_id)
    if row is None:
        raise HTTPException(status_code=404, detail="API key not found")
    if row.revoked_at is None:
        row.revoked_at = datetime.now(timezone.utc)
        audit.record(db, "apikey.revoked", entity_type="api_key", entity_id=row.id, details={"name": row.name, "keyPrefix": row.key_prefix})
        db.commit()
        db.refresh(row)
    return _key_out(row)


_OUTCOME_TO_STATUS = {"success": "ok", "refused": "denied", "failure": "error"}


def _entry_from_new(r: AppAuditLog) -> AuditEntryOut:
    """A row of the application audit log, in the shape this screen has always had. An API-key call shows the route template
    ("GET /api/v1/agents/{agent_id}"); an MCP call shows the tool name."""
    action = r.route if r.actor_type == "api_key" and r.route else r.action.removeprefix("mcp.")
    return AuditEntryOut(
        id=r.id, ts=r.occurred_at, actor_type=r.actor_type, actor_label=r.actor_label or r.actor_type, action=action,
        status=_OUTCOME_TO_STATUS.get(r.outcome, "ok"), detail=r.reason, ip=None if r.source_ip is None else str(r.source_ip),
    )


@router.get("/audit-log", response_model=AuditLogResponse)
def get_audit_log(
    limit: int = Query(default=100, ge=1, le=500),
    actor_type: str | None = Query(default=None, pattern="^(api_key|mcp)$"),
    db: Session = Depends(get_db),
):
    """The most recent authenticated API requests and MCP tool calls, newest first.

    Read from the application audit log (`app_audit_log`), which every new request is written to. The older rows in `api_audit_log`
    (written before 2026-12-10, now frozen) are merged in, so the history does not vanish from this screen."""
    # app_audit_log is not tenant-guarded automatically (it holds platform rows too), so the company is filtered here, from the
    # session the sign-in bound. No company bound: nothing from the new table (fail closed).
    tenant_id = db.info.get("tenant_id")
    new_stmt = select(AppAuditLog).where(AppAuditLog.actor_type.in_(("api_key", "mcp")), AppAuditLog.tenant_id == tenant_id)
    old_stmt = select(ApiAuditLog)
    if actor_type:
        new_stmt = new_stmt.where(AppAuditLog.actor_type == actor_type)
        old_stmt = old_stmt.where(ApiAuditLog.actor_type == actor_type)
    new_rows = db.scalars(new_stmt.order_by(AppAuditLog.occurred_at.desc()).limit(limit)).all() if tenant_id is not None else []  # (== None would mean IS NULL)
    entries = [_entry_from_new(r) for r in new_rows]
    entries += [
        AuditEntryOut(id=r.id, ts=r.ts, actor_type=r.actor_type, actor_label=r.actor_label, action=r.action, status=r.status, detail=r.detail, ip=r.ip)
        for r in db.scalars(old_stmt.order_by(ApiAuditLog.ts.desc()).limit(limit)).all()
    ]
    entries.sort(key=lambda e: e.ts, reverse=True)
    return AuditLogResponse(entries=entries[:limit])
