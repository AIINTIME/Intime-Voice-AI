import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.call import Call
from app.models.contact import Contact, ContactAuditLog
from app.schemas.contact import ContactCreate, ContactDeleteRequest, ContactListResponse, ContactOut, ContactUpdate
from app.schemas.contact_detail import ContactDetailOut
from app.services import dial_gateway
from app.services.tenancy import Context, get_context, require_any_page, scope, stamp_new

logger = logging.getLogger("contacts")


def _sync_do_not_call(db: Session, ctx: Context, contact: Contact) -> None:
    """Keeps the do-not-call list (app/services/dial_gateway.py) in step with this contact's Do Not Disturb switch, in the same
    transaction. A failure here must not break editing a contact: the dial gateway also checks flagged contacts directly."""
    try:
        with db.begin_nested():
            dial_gateway.sync_contact_flag(
                db, tenant_id=ctx.tenant_id, phone=contact.phone, flagged=contact.dnd_status == "flagged", user_id=ctx.user.id
            )
    except Exception:
        logger.exception("DND_LIST_SYNC_FAILED contact=%s", getattr(contact, "id", None))

# Every route needs a login and only touches this tenant's contacts (a User: only those assigned to or created by them).
# Reading contacts is allowed from the screens that show them (calls, campaigns, support); changing them needs the
# Contacts page.
router = APIRouter(prefix="/api/contacts", tags=["contacts"], dependencies=[Depends(get_context)])
_READ = [Depends(require_any_page("contacts", "call_history", "outbound_campaigns", "campaign_results", "customer_support"))]
_CONTACTS = [Depends(require_any_page("contacts"))]


def _last_call_map(db: Session, contact_ids: list[uuid.UUID], ctx: Context) -> dict[uuid.UUID, tuple[datetime, str]]:
    """One-shot lookup of each contact's most recent call (started_at, disposition)."""
    if not contact_ids:
        return {}

    ranked = (
        scope(
            select(
                Call.contact_id,
                Call.started_at,
                Call.disposition,
                func.row_number()
                .over(partition_by=Call.contact_id, order_by=Call.started_at.desc())
                .label("rn"),
            ),
            Call,
            ctx,
        )
        .where(Call.contact_id.in_(contact_ids))
        .subquery()
    )
    rows = db.execute(select(ranked.c.contact_id, ranked.c.started_at, ranked.c.disposition).where(ranked.c.rn == 1))
    return {row.contact_id: (row.started_at, row.disposition) for row in rows}


def _to_contact_out(contact: Contact, last_call: tuple[datetime, str] | None) -> ContactOut:
    out = ContactOut.model_validate(contact)
    if last_call:
        out.last_call_at, out.last_call_disposition = last_call
    return out


@router.get("", response_model=ContactListResponse, dependencies=_READ)
def list_contacts(
    search: str | None = None,
    tag: str | None = None,
    client: str | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    stmt = scope(select(Contact), Contact, ctx).where(Contact.deleted_at.is_(None))

    if client:
        stmt = stmt.where(Contact.client == client)
    if tag:
        stmt = stmt.where(Contact.tags.any(tag))
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(Contact.name.ilike(like), Contact.phone.ilike(like)))

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    stmt = stmt.order_by(Contact.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
    contacts = db.scalars(stmt).all()

    last_calls = _last_call_map(db, [c.id for c in contacts], ctx)

    return ContactListResponse(
        contacts=[_to_contact_out(c, last_calls.get(c.id)) for c in contacts],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{contact_id}", response_model=ContactDetailOut, dependencies=_READ)
def get_contact(contact_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    recent_calls = db.scalars(
        scope(select(Call), Call, ctx).where(Call.contact_id == contact_id).order_by(Call.started_at.desc()).limit(8)
    ).all()

    detail = ContactDetailOut.model_validate(contact)
    detail.calls = list(recent_calls)  # type: ignore[assignment]
    return detail


@router.post("", response_model=ContactOut, status_code=201, dependencies=_CONTACTS)
def create_contact(payload: ContactCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    contact = stamp_new(ctx, Contact(**payload.model_dump()))
    db.add(contact)
    if contact.dnd_status == "flagged":
        _sync_do_not_call(db, ctx, contact)
    db.commit()
    db.refresh(contact)
    return contact


@router.patch("/{contact_id}", response_model=ContactOut, dependencies=_CONTACTS)
def update_contact(contact_id: uuid.UUID, payload: ContactUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        if field == "custom_fields" and value is None:
            continue  # the column is NOT NULL; send {} to clear every custom field
        setattr(contact, field, value)

    if "dnd_status" in payload.model_fields_set or "phone" in payload.model_fields_set:
        _sync_do_not_call(db, ctx, contact)
    db.commit()
    db.refresh(contact)
    return contact


@router.delete("/{contact_id}", status_code=204, dependencies=_CONTACTS)
def delete_contact(contact_id: uuid.UUID, payload: ContactDeleteRequest | None = None, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    contact.deleted_at = datetime.now(timezone.utc)
    if contact.dnd_status == "flagged":
        _sync_do_not_call(db, ctx, contact)  # an erased person who asked not to be called stays protected
    db.add(
        stamp_new(
            ctx,
            ContactAuditLog(
                contact_id=contact_id,
                action="erasure_requested",
                reason=(payload.reason if payload and payload.reason else "Erasure requested via UI"),
            ),
        )
    )
    db.commit()
    return None
