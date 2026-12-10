"""Backend for Developers → MCP: the endpoint address, named connections (own token + own tool groups),
and the connected-clients list derived from the audit log."""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.mcp_server import groups as mg
from app.models.api_key import ApiAuditLog
from app.models.app_audit_log import AppAuditLog
from app.models.mcp_connection import McpConnection
from app.schemas.base import CamelModel
from app.services.tenancy import require_admin_page

# Admin only. MCP connections are not scoped to a tenant yet (Role_update_prd.md, deferred), so a User must never see or make them.
router = APIRouter(prefix="/api/developer/mcp", tags=["developer"], dependencies=[Depends(require_admin_page("developers.mcp"))])

CLIENT_WINDOW = timedelta(days=7)


class McpGroupOut(CamelModel):
    key: str
    label: str
    description: str


class McpConnectionOut(CamelModel):
    id: uuid.UUID
    name: str
    token_prefix: str
    groups: list[str]
    status: str  # active | revoked
    created_by: str
    created_at: datetime
    rotated_at: datetime | None
    last_used_at: datetime | None
    revoked_at: datetime | None


class McpClientOut(CamelModel):
    label: str
    last_connected_at: datetime
    tool_calls_7d: int


class McpConfigOut(CamelModel):
    endpoint_url: str
    groups: list[McpGroupOut]
    connections: list[McpConnectionOut]
    clients: list[McpClientOut]


class McpConnectionCreate(CamelModel):
    name: str = Field(min_length=1, max_length=100)
    groups: list[str] = []
    created_by: str = "Admin"


class McpConnectionUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    groups: list[str] | None = None


class McpConnectionCreated(CamelModel):
    connection: McpConnectionOut
    token: str  # shown once — only its hash is stored


def _endpoint(request: Request) -> str:
    base = settings.mcp_public_base_url or str(request.base_url)
    return base.rstrip("/") + "/mcp"


def _out(c: McpConnection) -> McpConnectionOut:
    return McpConnectionOut(
        id=c.id,
        name=c.name,
        token_prefix=c.token_prefix,
        groups=mg.valid_groups(c.groups),
        status="revoked" if c.revoked_at else "active",
        created_by=c.created_by,
        created_at=c.created_at,
        rotated_at=c.rotated_at,
        last_used_at=c.last_used_at,
        revoked_at=c.revoked_at,
    )


def _checked_groups(values: list[str]) -> list[str]:
    unknown = [g for g in values if g not in mg.GROUPS]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown tool group(s): {', '.join(unknown)}")
    return mg.valid_groups(values)


def _clean_name(name: str) -> str:
    name = name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Give the connection a name")
    return name


def _get_or_404(db: Session, connection_id: uuid.UUID) -> McpConnection:
    conn = db.get(McpConnection, connection_id)
    if conn is None:
        raise HTTPException(status_code=404, detail="Connection not found")
    return conn


def _config(db: Session, request: Request) -> McpConfigOut:
    since = datetime.now(timezone.utc) - CLIENT_WINDOW
    # Active first (newest first), revoked at the bottom.
    conns = db.scalars(select(McpConnection).order_by(McpConnection.revoked_at.is_not(None), McpConnection.created_at.desc())).all()
    # "Connected Clients" lists who can still connect: a revoked connection's past calls stay in the Audit Logs
    # but must not show up here as if it were still live.
    revoked_ids = [str(c.id) for c in conns if c.revoked_at is not None]
    # Calls come from the application audit log; the older rows in api_audit_log (written before 2026-12-10, now frozen) still count
    # for a week after the switch, so a client that was connected does not vanish from the list.
    new_query = (
        select(AppAuditLog.actor_label, func.max(AppAuditLog.occurred_at), func.count())
        .where(AppAuditLog.actor_type == "mcp", AppAuditLog.occurred_at >= since, AppAuditLog.tenant_id == db.info.get("tenant_id"))  # not tenant-guarded automatically
        .group_by(AppAuditLog.actor_label)
    )
    old_query = (
        select(ApiAuditLog.actor_label, func.max(ApiAuditLog.ts), func.count())
        .where(ApiAuditLog.actor_type == "mcp", ApiAuditLog.ts >= since)
        .group_by(ApiAuditLog.actor_label)
    )
    if revoked_ids:
        new_query = new_query.where(AppAuditLog.entity_id.is_(None) | AppAuditLog.entity_id.not_in(revoked_ids))
        old_query = old_query.where(ApiAuditLog.actor_id.is_(None) | ApiAuditLog.actor_id.not_in(revoked_ids))
    merged: dict[str, tuple[datetime, int]] = {}
    new_rows = db.execute(new_query).all() if db.info.get("tenant_id") is not None else []  # no company bound: nothing (== None would mean IS NULL)
    for label, last, count in [*new_rows, *db.execute(old_query).all()]:
        seen_last, seen_count = merged.get(label, (last, 0))
        merged[label] = (max(seen_last, last), seen_count + count)
    rows = sorted(((label, last, count) for label, (last, count) in merged.items()), key=lambda r: r[1], reverse=True)
    return McpConfigOut(
        endpoint_url=_endpoint(request),
        groups=[McpGroupOut(key=k, label=label, description=desc) for k, (label, desc) in mg.GROUPS.items()],
        connections=[_out(c) for c in conns],
        clients=[McpClientOut(label=label, last_connected_at=last, tool_calls_7d=count) for label, last, count in rows],
    )


@router.get("", response_model=McpConfigOut)
def get_mcp_config(request: Request, db: Session = Depends(get_db)):
    return _config(db, request)


@router.post("/connections", response_model=McpConnectionCreated, status_code=201)
def create_connection(payload: McpConnectionCreate, db: Session = Depends(get_db)):
    """Creates a connection with its own token (returned exactly once). It gets only the groups ticked here."""
    groups = _checked_groups(payload.groups)
    raw = mg.generate_token()
    conn = McpConnection(
        name=_clean_name(payload.name),
        token_prefix=mg.visible_prefix(raw),
        token_hash=mg.hash_token(raw),
        groups=groups,
        created_by=(payload.created_by or "Admin").strip() or "Admin",
    )
    db.add(conn)
    db.commit()
    db.refresh(conn)
    return McpConnectionCreated(connection=_out(conn), token=raw)


@router.patch("/connections/{connection_id}", response_model=McpConnectionOut)
def update_connection(connection_id: uuid.UUID, payload: McpConnectionUpdate, db: Session = Depends(get_db)):
    """Rename and/or change the allowed groups. Takes effect on the connection's very next tool call."""
    conn = _get_or_404(db, connection_id)
    if conn.revoked_at is not None:
        raise HTTPException(status_code=409, detail="This connection is revoked")
    if payload.name is not None:
        conn.name = _clean_name(payload.name)
    if payload.groups is not None:
        conn.groups = _checked_groups(payload.groups)
    db.commit()
    db.refresh(conn)
    return _out(conn)


@router.post("/connections/{connection_id}/rotate", response_model=McpConnectionCreated)
def rotate_connection(connection_id: uuid.UUID, db: Session = Depends(get_db)):
    """Issues a new token for this connection; the old one stops working immediately. Returned exactly once."""
    conn = _get_or_404(db, connection_id)
    if conn.revoked_at is not None:
        raise HTTPException(status_code=409, detail="This connection is revoked")
    raw = mg.generate_token()
    conn.token_hash = mg.hash_token(raw)
    conn.token_prefix = mg.visible_prefix(raw)
    conn.rotated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(conn)
    return McpConnectionCreated(connection=_out(conn), token=raw)


@router.post("/connections/{connection_id}/revoke", response_model=McpConnectionOut)
def revoke_connection(connection_id: uuid.UUID, db: Session = Depends(get_db)):
    """Permanently disables the connection (idempotent). Its token stops working at once."""
    conn = _get_or_404(db, connection_id)
    if conn.revoked_at is None:
        conn.revoked_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(conn)
    return _out(conn)
