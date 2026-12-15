import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.call import Call
from app.models.contact import Contact, ContactAuditLog
from app.schemas.contact import ContactCreate, ContactDeleteRequest, ContactListResponse, ContactOut, ContactUpdate
from app.schemas.contact_detail import ContactDetailOut
from app.services import audit, contact_pii, contact_purge, dial_gateway, pii_crypto, recycle_bin
from app.services.tenancy import Context, get_context, require_any_page, scope, stamp_new

PII_FIELDS = ("name", "phone", "email")

logger = logging.getLogger("contacts")


def _sync_do_not_call(db: Session, ctx: Context, contact: Contact) -> None:
    """Keeps the do-not-call list (app/services/dial_gateway.py) in step with this contact's Do Not Disturb switch, in the same
    transaction. A failure here must not break editing a contact: the dial gateway also checks flagged contacts directly.
    The phone is read through contact_pii.plain_phone: by the time this runs the column can hold ciphertext
    (pii_encrypted), and the list must hold the real digits."""
    try:
        with db.begin_nested():
            dial_gateway.sync_contact_flag(
                db,
                tenant_id=ctx.tenant_id,
                phone=contact_pii.plain_phone(contact),
                flagged=contact.dnd_status == "flagged",
                user_id=ctx.user.id,
            )
    except Exception:
        logger.exception("DND_LIST_SYNC_FAILED contact=%s", getattr(contact, "id", None))

# Every route needs a login and only touches this tenant's contacts (a User: only those assigned to or created by them).
# Reading contacts is allowed from the screens that show them (calls, campaigns, support); changing them needs the
# Contacts page.
router = APIRouter(prefix="/api/contacts", tags=["contacts"], dependencies=[Depends(get_context)])
_READ = [Depends(require_any_page("contacts", "call_history", "outbound_campaigns", "campaign_results", "customer_support"))]
_CONTACTS = [Depends(require_any_page("contacts.main"))]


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


def _decrypt_pii_onto(contact: Contact, out: ContactOut) -> None:
    """The response always shows the real value, regardless of how it's stored."""
    if not contact.pii_encrypted:
        return
    out.name = pii_crypto.decrypt(contact.tenant_id, contact.name)
    out.phone = pii_crypto.decrypt(contact.tenant_id, contact.phone)
    out.email = pii_crypto.decrypt(contact.tenant_id, contact.email) if contact.email else None


def _reencrypt_pii(contact: Contact, changed_fields: set[str]) -> None:
    """Keeps pii_encrypted's contract: name/phone/email are either all plain or all ciphertext on
    a given row, never mixed — a reader only checks the one flag. Call after the new plain values
    (from a create or update payload) are already set via setattr/the model constructor.

    A row not yet encrypted that has ANY of these fields touched moves ALL THREE together (even
    the ones this particular write didn't change), since a field this write left alone is still
    plain text — leaving it that way under pii_encrypted=True would make a future read try to
    Fernet-decrypt a value that was never encrypted. A row already encrypted only re-encrypts the
    field(s) this write actually changed; the rest are already correct ciphertext."""
    touched = changed_fields & set(PII_FIELDS)
    if not touched:
        return
    fields_to_encrypt = set(PII_FIELDS) if not contact.pii_encrypted else touched
    contact.pii_encrypted = True
    for field in fields_to_encrypt:
        value = getattr(contact, field)
        if value is not None:
            setattr(contact, field, pii_crypto.encrypt(contact.tenant_id, value))


def _to_contact_out(contact: Contact, last_call: tuple[datetime, str] | None) -> ContactOut:
    out = ContactOut.model_validate(contact)
    _decrypt_pii_onto(contact, out)
    if last_call:
        out.last_call_at, out.last_call_disposition = last_call
    return out


@router.get("", response_model=ContactListResponse, dependencies=_READ)
def list_contacts(
    search: str | None = None,
    tag: str | None = None,
    client: str | None = None,
    trash: bool = Query(default=False, description="The Contacts recycle bin: soft-deleted contacts instead of active ones"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    stmt = scope(select(Contact), Contact, ctx).where(Contact.deleted_at.is_not(None) if trash else Contact.deleted_at.is_(None))

    if client:
        stmt = stmt.where(Contact.client == client)
    if tag:
        stmt = stmt.where(Contact.tags.any(tag))

    if search:
        # Can't ILIKE name/phone in SQL any more — an encrypted row stores ciphertext there, which
        # has no relationship to the plaintext search term. Every row this tenant's OTHER (non-PII)
        # filters already narrowed down to gets decrypted here and filtered in Python instead, then
        # the filtered list is paginated in memory. Real cost: every filter-matching row is
        # decrypted on every search request, not just the page shown — fine at today's per-tenant
        # contact counts; revisit (e.g. a dedicated search index) if a tenant's list gets very large.
        stmt = stmt.order_by(Contact.deleted_at.desc() if trash else Contact.updated_at.desc())
        candidates = db.scalars(stmt).all()
        needle = search.lower()
        matching = [
            c
            for c in candidates
            if needle in pii_crypto.decrypt_if_needed(c.tenant_id, c.name, c.pii_encrypted).lower()
            or needle in pii_crypto.decrypt_if_needed(c.tenant_id, c.phone, c.pii_encrypted).lower()
        ]
        total = len(matching)
        start = (page - 1) * page_size
        contacts = matching[start : start + page_size]
    else:
        total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
        stmt = stmt.order_by(Contact.deleted_at.desc() if trash else Contact.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)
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
    _decrypt_pii_onto(contact, detail)
    detail.calls = list(recent_calls)  # type: ignore[assignment]
    return detail


@router.post("", response_model=ContactOut, status_code=201, dependencies=_CONTACTS)
def create_contact(payload: ContactCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    contact = stamp_new(ctx, Contact(**payload.model_dump()))
    _reencrypt_pii(contact, changed_fields=set(PII_FIELDS))
    db.add(contact)
    if contact.dnd_status == "flagged":
        _sync_do_not_call(db, ctx, contact)
    db.commit()
    db.refresh(contact)
    return _to_contact_out(contact, None)


@router.patch("/{contact_id}", response_model=ContactOut, dependencies=_CONTACTS)
def update_contact(contact_id: uuid.UUID, payload: ContactUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if field == "custom_fields" and value is None:
            continue  # the column is NOT NULL; send {} to clear every custom field
        setattr(contact, field, value)
    _reencrypt_pii(contact, changed_fields=set(updates.keys()))

    if "dnd_status" in payload.model_fields_set or "phone" in payload.model_fields_set:
        _sync_do_not_call(db, ctx, contact)
    db.commit()
    db.refresh(contact)
    return _to_contact_out(contact, None)


@router.delete("/{contact_id}", status_code=204, dependencies=_CONTACTS)
def delete_contact(contact_id: uuid.UUID, payload: ContactDeleteRequest | None = None, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Moves the contact to the recycle bin (`deleted_at`) — not a real row delete.

    Unless the company has turned the Contacts recycle bin off (Settings > Recycle Bin): then this immediately
    follows with the same erasure `delete_contact_permanently` does, in one request."""
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    # Read before any mutation: on a missing-table rollback (see app/services/recycle_bin.py) there is nothing yet
    # in this transaction to lose.
    skip_bin = not recycle_bin.enabled(db, ctx.tenant_id, recycle_bin.KIND_CONTACT)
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
    if skip_bin:
        contact_purge.purge_contact_with_trail(db, ctx.tenant_id, contact, ctx.user)
    db.commit()
    return None


@router.post("/{contact_id}/restore", response_model=ContactOut, dependencies=_CONTACTS)
def restore_contact(contact_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Takes a contact out of the Recycle bin."""
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_not(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found in the Recycle bin")
    contact.deleted_at = None
    db.add(stamp_new(ctx, ContactAuditLog(contact_id=contact_id, action="restored", reason="Restored from Recycle bin")))
    db.commit()
    db.refresh(contact)
    return _to_contact_out(contact, None)


@router.delete("/{contact_id}/permanent", status_code=204, dependencies=_CONTACTS)
def delete_contact_permanently(contact_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Deletes a contact that is in the Recycle bin from the database for good. It cannot be undone. Its calls and
    scheduled calls stay and show "Deleted contact" (app/services/contact_purge.py says exactly what goes and what stays)."""
    contact = db.scalar(scope(select(Contact), Contact, ctx).where(Contact.id == contact_id, Contact.deleted_at.is_not(None)))
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found in the Recycle bin")
    contact_purge.purge_contact_with_trail(db, ctx.tenant_id, contact, ctx.user)
    db.commit()
    return None
