"""The dial gateway: the one checkpoint every outbound call passes before it can reach the phone carrier.

How it is enforced, not just promised:
  * `authorize()` is the only way to get a `DialTicket`.
  * `livekit_dispatch.place_call` / `place_call_sync` (the only code that talks to the carrier for a customer call)
    REFUSE to run without a ticket for that same number. A new dial path that forgets the gateway fails on its first call
    with GatewayBypass instead of silently dialling anyone.
  * tests/test_dial_gateway_paths.py searches the code and fails if anything else builds a ticket or reaches the carrier.

What it checks today: the do-not-call list (`do_not_call_numbers`) and, as a second source, contacts flagged Do Not
Disturb, deleted contacts included (an erased person stays protected).

Modes (settings.dial_gateway_mode, default "off"):
  off      no check at all, behaviour exactly as before the gateway existed
  shadow   checks and logs "would refuse", never stops a call
  enforce  refuses a number on the list; any unexpected error also refuses (fail closed), because a compliance check
           that silently passes when it breaks is no check. Apply the migration before enabling enforce.

Calling hours are NOT checked here: they stay as they are (Agent Studio > Outbound window, app/services/call_guard.py).
The warm transfer to a human colleague (livekit_dispatch.dial_transfer_participant) is also outside this gateway: it dials
a number the customer configured, not a caller. [TO CONFIRM]"""

import logging
import re
import time
import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.contact import Contact
from app.models.do_not_call import DoNotCallNumber

logger = logging.getLogger("dial_gateway")

DND_MESSAGE = "This number is on the do-not-call list, so no call was placed."

REASON_LIST = "do_not_call_list"
REASON_CONTACT = "contact_flagged"
REASON_INVALID = "invalid_number"
REASON_ERROR = "gateway_error"


def digits(phone: str | None) -> str:
    """Digits only, so '+91 98765-43210' and '919876543210' compare equal."""
    return re.sub(r"\D", "", phone or "")


def tail10(d: str) -> str:
    return d[-10:] if len(d) >= 10 else d


def _mask(d: str) -> str:
    """Last 4 digits only, for logs."""
    return f"***{d[-4:]}" if d else "***"


class DialRefused(Exception):
    """The gateway refused this call. `message` is safe to show to the user."""

    def __init__(self, reason: str, message: str):
        super().__init__(message)
        self.reason = reason
        self.message = message


class GatewayBypass(RuntimeError):
    """Someone tried to reach the carrier without a ticket from the gateway. This is a bug in the calling code."""


@dataclass(frozen=True)
class DialTicket:
    """Proof that the gateway looked at this number. Only `authorize()` (and, in tests, `unchecked()`) creates one."""

    phone_digits: str
    tenant_id: uuid.UUID | None
    origin: str
    mode: str
    issued_at: float = 0.0

    @classmethod
    def unchecked(cls, phone: str, origin: str = "test") -> "DialTicket":
        """A ticket that skips the check. For tests only: tests/test_dial_gateway_paths.py fails if app code uses it."""
        return cls(phone_digits=digits(phone), tenant_id=None, origin=origin, mode="unchecked", issued_at=time.time())


def require_ticket(ticket: object, to: str) -> DialTicket:
    """Called by the carrier code. A missing ticket, or a ticket for a different number, is refused."""
    if not isinstance(ticket, DialTicket):
        raise GatewayBypass("A call may only reach the carrier with a DialTicket from dial_gateway.authorize().")
    if ticket.phone_digits != digits(to):
        raise GatewayBypass("The DialTicket is for a different number than the one being dialled.")
    return ticket


# ---------- looking a number up ----------

def _list_hit(db: Session, tenant_id: uuid.UUID | None, d: str) -> bool:
    stmt = select(DoNotCallNumber.id).where(DoNotCallNumber.removed_at.is_(None))
    if tenant_id is not None:
        stmt = stmt.where(DoNotCallNumber.tenant_id == tenant_id)
    if len(d) >= 10:
        stmt = stmt.where(DoNotCallNumber.phone_tail10 == tail10(d))
    else:
        stmt = stmt.where(DoNotCallNumber.phone_digits == d)
    return db.scalar(stmt.limit(1)) is not None


def _contact_hit(db: Session, tenant_id: uuid.UUID | None, d: str) -> bool:
    """A contact flagged Do Not Disturb. Deleted contacts are included on purpose."""
    base = select(Contact.id).where(Contact.dnd_status == "flagged")
    if tenant_id is not None:
        base = base.where(Contact.tenant_id == tenant_id)
    if db.get_bind().dialect.name == "postgresql":
        stripped = func.regexp_replace(Contact.phone, r"\D", "", "g")
        cond = func.right(stripped, 10) == tail10(d) if len(d) >= 10 else stripped == d
        return db.scalar(base.where(cond).limit(1)) is not None
    # Portable path (SQLite in tests): compare in Python.
    phones = db.scalars(base.with_only_columns(Contact.phone)).all()
    return any(tail10(digits(p)) == tail10(d) for p in phones if digits(p))


def blocked_reason(db: Session, *, tenant_id: uuid.UUID | None, phone_digits: str) -> str | None:
    """Why this number must not be called, or None. The do-not-call list first, then flagged contacts."""
    if _list_hit(db, tenant_id, phone_digits):
        return REASON_LIST
    if _contact_hit(db, tenant_id, phone_digits):
        return REASON_CONTACT
    return None


# ---------- the checkpoint ----------

def authorize(db: Session, *, tenant_id: uuid.UUID | None, phone: str, origin: str) -> DialTicket:
    """Check a number and return the ticket the carrier code requires. Raises DialRefused when the mode is "enforce" and
    the number must not be called. `origin` names the dial path ("outbound_api", "scheduler", "campaign", ...) for the logs."""
    mode = settings.dial_gateway_mode
    d = digits(phone)

    def ticket() -> DialTicket:
        return DialTicket(phone_digits=d, tenant_id=tenant_id, origin=origin, mode=mode, issued_at=time.time())

    if mode == "off":
        return ticket()

    if not d:
        logger.warning("DIAL_GATEWAY_%s origin=%s tenant=%s reason=%s", "REFUSED" if mode == "enforce" else "SHADOW", origin, tenant_id, REASON_INVALID)
        if mode == "enforce":
            raise DialRefused(REASON_INVALID, "That is not a valid phone number, so no call was placed.")
        return ticket()

    try:
        reason = blocked_reason(db, tenant_id=tenant_id, phone_digits=d)
    except Exception:
        logger.exception("DIAL_GATEWAY_ERROR origin=%s tenant=%s number=%s mode=%s", origin, tenant_id, _mask(d), mode)
        if mode == "enforce":
            raise DialRefused(REASON_ERROR, "The call check could not be completed, so no call was placed. Try again.") from None
        return ticket()

    if reason is None:
        logger.info("DIAL_GATEWAY_ALLOWED origin=%s tenant=%s number=%s mode=%s", origin, tenant_id, _mask(d), mode)
        return ticket()

    if mode == "enforce":
        logger.warning("DIAL_GATEWAY_REFUSED origin=%s tenant=%s number=%s reason=%s", origin, tenant_id, _mask(d), reason)
        raise DialRefused(reason, DND_MESSAGE)
    logger.warning("DIAL_GATEWAY_SHADOW_WOULD_REFUSE origin=%s tenant=%s number=%s reason=%s", origin, tenant_id, _mask(d), reason)
    return ticket()


# ---------- keeping the list ----------

def add_number(
    db: Session,
    *,
    tenant_id: uuid.UUID,
    phone: str,
    reason: str = "manual",
    note: str | None = None,
    user_id: uuid.UUID | None = None,
) -> DoNotCallNumber | None:
    """Put a number on the tenant's list (or put it back after it was removed). Adds to the session; the caller commits.
    Returns None for a number with too few digits to be a phone number."""
    d = digits(phone)
    if len(d) < 7:
        return None
    row = db.scalar(
        select(DoNotCallNumber).where(DoNotCallNumber.tenant_id == tenant_id, DoNotCallNumber.phone_digits == d)
    )
    if row is None:
        row = DoNotCallNumber(
            tenant_id=tenant_id, phone_digits=d, phone_tail10=tail10(d), reason=reason, note=note, added_by_user_id=user_id
        )
        db.add(row)
    elif row.removed_at is not None:
        row.removed_at = None
        row.removed_by_user_id = None
        row.removal_reason = None
        row.reason = reason
        row.note = note
        row.added_by_user_id = user_id
    db.flush()
    return row


def sync_contact_flag(
    db: Session, *, tenant_id: uuid.UUID, phone: str, flagged: bool, user_id: uuid.UUID | None = None
) -> None:
    """Keeps the list in step with the Do Not Disturb switch on a contact. Flagging puts the number on the list.
    Clearing the switch takes off only an entry that the switch itself added: a number someone put on the list by hand
    (or after a request to stop) stays until an Admin removes it. The caller commits."""
    d = digits(phone)
    if len(d) < 7:
        return
    if flagged:
        add_number(db, tenant_id=tenant_id, phone=phone, reason="contact_flagged", user_id=user_id)
        return
    row = db.scalar(
        select(DoNotCallNumber).where(
            DoNotCallNumber.tenant_id == tenant_id,
            DoNotCallNumber.phone_digits == d,
            DoNotCallNumber.removed_at.is_(None),
            DoNotCallNumber.reason == "contact_flagged",
        )
    )
    if row is not None:
        remove_number(db, row=row, reason="contact_unflagged", user_id=user_id)


def remove_number(
    db: Session, *, row: DoNotCallNumber, reason: str, user_id: uuid.UUID | None = None
) -> DoNotCallNumber:
    """Take a number off the list. The row is kept, with who removed it and why. The caller commits."""
    from datetime import datetime, timezone

    row.removed_at = datetime.now(timezone.utc)
    row.removed_by_user_id = user_id
    row.removal_reason = reason
    db.flush()
    return row
