"""The do-not-call list (see app/services/dial_gateway.py).

  GET   /api/do-not-call                 this organisation's list (numbers only, no names)
  POST  /api/do-not-call                 put a number on the list
  POST  /api/do-not-call/{id}/remove     take a number off (Admin only, with a reason). The row is kept as history.

Needs the Contacts page. Everything is limited to the caller's own tenant. Whether the list is enforced on calls is the
server mode DIAL_GATEWAY_MODE (off, shadow or enforce), shown in every list response."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.do_not_call import DoNotCallNumber
from app.schemas.do_not_call import DoNotCallAdd, DoNotCallList, DoNotCallOut, DoNotCallRemove
from app.services import dial_gateway
from app.services.tenancy import Context, get_context, require_admin, require_page

router = APIRouter(prefix="/api/do-not-call", tags=["do-not-call"], dependencies=[Depends(require_page("contacts"))])


def _out(row: DoNotCallNumber) -> DoNotCallOut:
    return DoNotCallOut(
        id=row.id,
        phone=f"+{row.phone_digits}",
        reason=row.reason,
        note=row.note,
        added_at=row.added_at,
        removed_at=row.removed_at,
        removal_reason=row.removal_reason,
    )


@router.get("", response_model=DoNotCallList)
def list_numbers(
    q: str | None = Query(default=None, max_length=32, description="Part of a number"),
    include_removed: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    ctx: Context = Depends(get_context),
):
    stmt = select(DoNotCallNumber).where(DoNotCallNumber.tenant_id == ctx.tenant_id)
    if not include_removed:
        stmt = stmt.where(DoNotCallNumber.removed_at.is_(None))
    needle = dial_gateway.digits(q)
    if needle:
        stmt = stmt.where(DoNotCallNumber.phone_digits.contains(needle))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(DoNotCallNumber.added_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return DoNotCallList(
        items=[_out(r) for r in rows], total=total, page=page, page_size=page_size, gateway_mode=settings.dial_gateway_mode
    )


@router.post("", response_model=DoNotCallOut, status_code=201)
def add_number(payload: DoNotCallAdd, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    digits = dial_gateway.digits(payload.phone)
    if not 7 <= len(digits) <= 15:
        raise HTTPException(status_code=422, detail="Enter a phone number with 7 to 15 digits, country code included.")
    row = dial_gateway.add_number(
        db, tenant_id=ctx.tenant_id, phone=payload.phone, reason=payload.reason, note=payload.note, user_id=ctx.user.id
    )
    db.commit()
    db.refresh(row)
    return _out(row)


@router.post("/{number_id}/remove", response_model=DoNotCallOut)
def remove_number(
    number_id: uuid.UUID,
    payload: DoNotCallRemove,
    db: Session = Depends(get_db),
    ctx: Context = Depends(require_admin),
):
    row = db.scalar(
        select(DoNotCallNumber).where(DoNotCallNumber.id == number_id, DoNotCallNumber.tenant_id == ctx.tenant_id)
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Number not found")  # also what another tenant's id looks like
    if row.removed_at is not None:
        raise HTTPException(status_code=409, detail="This number was already removed from the list.")
    dial_gateway.remove_number(db, row=row, reason=payload.reason.strip(), user_id=ctx.user.id)
    db.commit()
    db.refresh(row)
    return _out(row)
