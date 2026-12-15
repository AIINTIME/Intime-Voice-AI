"""Delete a contact for good (the Contacts recycle bin's "Delete permanently", and the same thing done in bulk by
app/services/recycle_bin.py when a company turns the Contacts recycle bin off).

What goes with the contact: nothing but the row itself. What stays, with the contact link set to empty (shown as
"Deleted contact", app/services/contact_label.py): calls, scheduled calls, campaign contacts and call usage. The
do-not-call list is untouched either way — it is keyed by phone digits (app/models/do_not_call.py), never by
contact_id, so an erased person who had flagged themselves stays protected (same reasoning as delete_contact's own
Do Not Disturb sync, app/routers/contacts.py::_sync_do_not_call).

Explicit bulk updates, then a Core DELETE (not `db.delete(contact)`), so this never depends on every call row for the
contact being loaded into the session first and never asks the ORM to cascade the `calls` relationship row by row
(same pattern, same reasoning, as app/services/agent_purge.py) — the foreign keys (migration f3c6b8a1d947) are the
safety net, not the only mechanism.

The caller commits."""

import uuid

from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from app.models.call import Call
from app.models.contact import Contact, ContactAuditLog
from app.models.scheduled_call import ScheduledCall
from app.models.user import User
from app.services import audit, contact_pii

# History rows that keep existing: (model, column) pairs whose contact link becomes empty.
_KEPT = (
    (Call, "calls"),
    (ScheduledCall, "scheduled_calls"),
)


def _masked_phone(contact: Contact) -> str:
    phone = contact_pii.plain_phone(contact) or ""
    digits = "".join(c for c in phone if c.isdigit())
    return f"***{digits[-4:]}" if len(digits) >= 4 else "***"


def purge_contact(db: Session, contact: Contact) -> dict:
    contact_id: uuid.UUID = contact.id
    counts: dict = {}
    for model, key in _KEPT:
        counts["kept_" + key] = db.execute(update(model).where(model.contact_id == contact_id).values(contact_id=None)).rowcount or 0
    db.flush()
    db.expunge(contact)  # the bulk statements above already made its relationships stale; the row is removed by the statement below
    db.execute(delete(Contact).where(Contact.id == contact_id))
    return counts


def purge_contact_with_trail(db: Session, tenant_id: uuid.UUID, contact: Contact, actor: User | None = None) -> dict:
    """purge_contact, plus the final ContactAuditLog snapshot row (a name/masked-phone snapshot, since the contact
    itself won't be there afterwards to look up — its own contact_id goes to NULL with it, migration f3c6b8a1d947)
    and the app_audit_log row. Caller commits. Needs only a tenant_id and an optional actor, not a full request
    Context, so it is the one purge path both the Contacts router and recycle_bin.py's bulk purge-on-toggle-off
    share."""
    name, masked, contact_id = contact_pii.plain_name(contact), _masked_phone(contact), contact.id
    db.add(ContactAuditLog(tenant_id=tenant_id, contact_id=contact_id, action="purged", reason=f"Deleted for good: {name} ({masked})"))
    db.flush()
    counts = purge_contact(db, contact)
    audit.record(db, "contact.purged", user=actor, tenant_id=tenant_id, entity_type="contact", entity_id=contact_id, details={"name": name, **counts})
    return counts
