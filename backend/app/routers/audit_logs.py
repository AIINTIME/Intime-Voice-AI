"""Account > Audit Logs: the company's own application audit log (`app_audit_log`, app/services/audit.py).

  GET /api/audit-logs            newest first, filtered, paged by sequence number
  GET /api/audit-logs/filters    what the filter boxes offer (categories, people)
  GET /api/audit-logs/verify     walks the company's hash chain and names the first row that was missing, re-linked or changed
  GET /api/audit-logs/export     the same filter as a CSV file (at most EXPORT_LIMIT rows)

Admin only. The company always comes from the login, never from the request, and every query names it: an Admin never sees another
company's rows, nor the rows that belong to no company. Viewing the list is not logged (it would log itself forever); an export and
a verification are (`audit.exported`, `audit.verified`), as in the Super Admin's log. Stored IP addresses are already masked."""

import csv
import io
import json
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.app_audit_log import AppAuditLog
from app.schemas.base import CamelModel
from app.services import audit
from app.services.tenancy import Context, require_admin

router = APIRouter(prefix="/api/audit-logs", tags=["audit-logs"], dependencies=[Depends(require_admin)])

MAX_PAGE = 200
EXPORT_LIMIT = 10_000
OUTCOMES = audit.OUTCOMES
CSV_COLUMNS = (
    "seq", "occurredAt", "actorEmail", "actorRole", "actorType", "action", "category", "outcome", "reason",
    "entityType", "entityId", "sourceIp", "userAgent", "requestId", "route", "details", "rowHash",
)


class AuditEntryOut(CamelModel):
    id: uuid.UUID
    seq: int
    occurred_at: datetime
    actor_user_id: uuid.UUID | None
    actor_email: str | None
    actor_role: str | None
    actor_type: str
    action: str
    category: str
    outcome: str
    reason: str | None
    entity_type: str | None
    entity_id: str | None
    details: dict | None
    source_ip: str | None
    user_agent: str | None
    request_id: uuid.UUID | None
    route: str | None
    row_hash: str


class AuditListOut(CamelModel):
    entries: list[AuditEntryOut]
    next_before_seq: int | None  # pass it back as before_seq for the next (older) page; None at the end


class ActorOut(CamelModel):
    user_id: uuid.UUID
    email: str | None


class AuditFiltersOut(CamelModel):
    categories: list[str]
    outcomes: list[str]
    actors: list[ActorOut]


class VerifyOut(CamelModel):
    ok: bool
    checked: int
    head_seq: int | None
    head_hash: str | None
    first_bad_seq: int | None
    reason: str | None


def _entry(row: AppAuditLog) -> AuditEntryOut:
    return AuditEntryOut(
        id=row.id, seq=row.seq, occurred_at=row.occurred_at, actor_user_id=row.actor_user_id, actor_email=row.actor_email,
        actor_role=row.actor_role, actor_type=row.actor_type, action=row.action, category=row.category, outcome=row.outcome,
        reason=row.reason, entity_type=row.entity_type, entity_id=row.entity_id, details=row.details,
        source_ip=None if row.source_ip is None else str(row.source_ip), user_agent=row.user_agent, request_id=row.request_id,
        route=row.route, row_hash=row.row_hash,
    )


def _like(value: str) -> str:
    """A contains-pattern that treats the person's text literally (no % or _ wildcards)."""
    return "%" + value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _filtered(
    ctx: Context, *, actor: uuid.UUID | None, category: str | None, outcome: str | None, action: str | None, search: str | None,
    date_from: datetime | None, date_to: datetime | None, entity_type: str | None = None, entity_id: str | None = None,
):
    stmt = select(AppAuditLog).where(AppAuditLog.tenant_id == ctx.tenant_id)
    if actor is not None:
        stmt = stmt.where(AppAuditLog.actor_user_id == actor)
    if category:
        stmt = stmt.where(AppAuditLog.category == category)
    if outcome:
        if outcome not in OUTCOMES:
            raise HTTPException(status_code=422, detail="Unknown outcome.")
        stmt = stmt.where(AppAuditLog.outcome == outcome)
    if action:
        stmt = stmt.where(AppAuditLog.action.like(_like(action), escape="\\"))
    if entity_type:
        stmt = stmt.where(AppAuditLog.entity_type == entity_type)
    if entity_id:
        stmt = stmt.where(AppAuditLog.entity_id == entity_id)
    if search:
        pattern = _like(search)
        stmt = stmt.where(
            AppAuditLog.action.like(pattern, escape="\\") | AppAuditLog.actor_email.like(pattern, escape="\\") | AppAuditLog.entity_id.like(pattern, escape="\\")
        )
    if date_from is not None:
        stmt = stmt.where(AppAuditLog.occurred_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(AppAuditLog.occurred_at <= date_to)
    return stmt


@router.get("", response_model=AuditListOut)
def list_entries(
    actor: uuid.UUID | None = None,
    category: str | None = Query(default=None, max_length=24),
    outcome: str | None = Query(default=None, max_length=10),
    action: str | None = Query(default=None, max_length=64),
    search: str | None = Query(default=None, max_length=100),
    entity_type: str | None = Query(default=None, max_length=48),
    entity_id: str | None = Query(default=None, max_length=64),
    date_from: datetime | None = Query(default=None, alias="from"),
    date_to: datetime | None = Query(default=None, alias="to"),
    before_seq: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=MAX_PAGE),
    ctx: Context = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stmt = _filtered(ctx, actor=actor, category=category, outcome=outcome, action=action, search=search, date_from=date_from, date_to=date_to,
                     entity_type=entity_type, entity_id=entity_id)
    if before_seq is not None:
        stmt = stmt.where(AppAuditLog.seq < before_seq)
    rows = db.scalars(stmt.order_by(AppAuditLog.seq.desc()).limit(limit + 1)).all()
    more = len(rows) > limit
    rows = rows[:limit]
    return AuditListOut(entries=[_entry(r) for r in rows], next_before_seq=rows[-1].seq if more and rows else None)


@router.get("/filters", response_model=AuditFiltersOut)
def filters(ctx: Context = Depends(require_admin), db: Session = Depends(get_db)):
    categories = db.scalars(select(AppAuditLog.category).where(AppAuditLog.tenant_id == ctx.tenant_id).distinct().order_by(AppAuditLog.category)).all()
    people = db.execute(
        select(AppAuditLog.actor_user_id, func.max(AppAuditLog.actor_email))
        .where(AppAuditLog.tenant_id == ctx.tenant_id, AppAuditLog.actor_user_id.is_not(None))
        .group_by(AppAuditLog.actor_user_id)
    ).all()
    actors = sorted((ActorOut(user_id=uid, email=email) for uid, email in people), key=lambda a: (a.email or "").lower())
    return AuditFiltersOut(categories=list(categories), outcomes=list(OUTCOMES), actors=actors)


def run_verify(db: Session, tenant_id: uuid.UUID, from_seq: int, to_seq: int | None) -> dict:
    """The database function walks the chain (it only exists on PostgreSQL; migration d4e0a6c3f257)."""
    row = db.execute(
        text("select ok, checked, head_seq, head_hash, first_bad_seq, reason from app_audit_verify(:tenant, :from_seq, :to_seq)"),
        {"tenant": tenant_id, "from_seq": from_seq, "to_seq": to_seq},
    ).one()
    return {"ok": row.ok, "checked": row.checked, "head_seq": row.head_seq, "head_hash": row.head_hash, "first_bad_seq": row.first_bad_seq, "reason": row.reason}


@router.get("/verify", response_model=VerifyOut)
def verify(
    from_seq: int = Query(default=1, ge=1, alias="fromSeq"),
    to_seq: int | None = Query(default=None, ge=1, alias="toSeq"),
    ctx: Context = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Checks this company's log, row by row, from the first row (or the range asked for). A tampered log answers ok=false with the
    first bad sequence number and why. The result is itself logged, including a failed one."""
    try:
        result = run_verify(db, ctx.tenant_id, from_seq, to_seq)
    except Exception as exc:  # the table or function is missing (migration not applied): say so, never guess "ok"
        db.rollback()
        raise HTTPException(status_code=503, detail="The audit log cannot be verified here: its database update has not been applied.") from exc
    audit.record(
        db, "audit.verified", user=ctx.user, tenant_id=ctx.tenant_id, outcome="success" if result["ok"] else "failure",
        reason=None if result["ok"] else result["reason"], entity_type="audit_log", entity_id=ctx.tenant_id,
        details={"checked": result["checked"], "headSeq": result["head_seq"], "firstBadSeq": result["first_bad_seq"], "fromSeq": from_seq, "toSeq": to_seq},
    )
    db.commit()
    return VerifyOut(**result)


def _safe_cell(value) -> str:
    """One CSV cell. A text that starts with = + - @ (or a tab or return) is read as a formula by spreadsheets, so it gets a leading quote."""
    if value is None:
        return ""
    text_value = value if isinstance(value, str) else str(value)
    return "'" + text_value if text_value[:1] in ("=", "+", "-", "@", "\t", "\r") else text_value


@router.get("/export")
def export(
    actor: uuid.UUID | None = None,
    category: str | None = Query(default=None, max_length=24),
    outcome: str | None = Query(default=None, max_length=10),
    action: str | None = Query(default=None, max_length=64),
    search: str | None = Query(default=None, max_length=100),
    entity_type: str | None = Query(default=None, max_length=48),
    entity_id: str | None = Query(default=None, max_length=64),
    date_from: datetime | None = Query(default=None, alias="from"),
    date_to: datetime | None = Query(default=None, alias="to"),
    ctx: Context = Depends(require_admin),
    db: Session = Depends(get_db),
):
    stmt = _filtered(ctx, actor=actor, category=category, outcome=outcome, action=action, search=search, date_from=date_from, date_to=date_to,
                     entity_type=entity_type, entity_id=entity_id)
    rows = db.scalars(stmt.order_by(AppAuditLog.seq.desc()).limit(EXPORT_LIMIT + 1)).all()
    truncated = len(rows) > EXPORT_LIMIT
    rows = rows[:EXPORT_LIMIT]
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(CSV_COLUMNS)
    for r in rows:
        entry = _entry(r)
        writer.writerow([
            _safe_cell(v) for v in (
                entry.seq, entry.occurred_at.isoformat(), entry.actor_email, entry.actor_role, entry.actor_type, entry.action, entry.category,
                entry.outcome, entry.reason, entry.entity_type, entry.entity_id, entry.source_ip, entry.user_agent, entry.request_id,
                entry.route, json.dumps(entry.details, separators=(",", ":"), sort_keys=True) if entry.details is not None else "", entry.row_hash,
            )
        ])
    filters_used = {k: v for k, v in {
        "actor": actor, "category": category, "outcome": outcome, "action": action, "search": search,
        "from": date_from, "to": date_to, "entityType": entity_type, "entityId": entity_id,
    }.items() if v not in (None, "")}
    audit.record(
        db, "audit.exported", user=ctx.user, tenant_id=ctx.tenant_id, entity_type="audit_log", entity_id=ctx.tenant_id,
        details={"rows": len(rows), "truncated": truncated, "filters": filters_used},
    )
    db.commit()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    headers = {"Content-Disposition": f'attachment; filename="audit-log-{stamp}.csv"', "X-Rows-Truncated": "true" if truncated else "false", "Cache-Control": "no-store"}
    return Response(content="﻿" + buffer.getvalue(), media_type="text/csv; charset=utf-8", headers=headers)
