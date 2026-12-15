"""Customer Support ticket rules: allowed values, attachment limits, filename safety, activity log and events."""

import re
import uuid
from datetime import datetime, timezone
from pathlib import PurePosixPath, PureWindowsPath

from sqlalchemy.orm import Session

from app.models.support_ticket import SupportTicket, SupportTicketEvent
from app.services import integration_events as ie

CATEGORIES = ("bug", "billing", "feature-request", "agent-quality", "general")
PRIORITIES = ("low", "medium", "high", "urgent")
STATUSES = ("open", "in-progress", "waiting-on-client", "resolved", "closed")
CLOSED_STATUSES = ("resolved", "closed")

# Same ceiling as the Vobiz support form: 20MB of attachments per ticket (and per upload request).
MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
MAX_FILENAME_LEN = 120
# Documents and images people actually attach. Anything executable/scriptable (html, svg, js, exe, ...) is refused.
ALLOWED_EXTENSIONS = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".log": "text/plain",
    ".csv": "text/csv",
    ".json": "application/json",
    ".zip": "application/zip",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


IMAGE_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".gif", ".webp"})
ATTACHMENT_CATEGORIES = ("images", "files")
# Basename of a tenant-tree key: HH-0004_image1.jpeg / HH-0004_file2.xlsx
_TREE_NAME = re.compile(r"^HH-\d{4,}_(?P<kind>image|file)(?P<n>\d+)\.[a-z0-9]+$")


def ticket_code(number: int) -> str:
    """The ticket id people see and quote, for example HH-0004. Same rule as the UI's ticketCode()."""
    return f"HH-{int(number):04d}"


def _extension(filename: str) -> str:
    dot = filename.rfind(".")
    return filename[dot:].lower() if dot != -1 else ""


def attachment_category(filename: str) -> str:
    """'images' for picture types, 'files' for everything else on the allowed list."""
    return "images" if _extension(filename) in IMAGE_EXTENSIONS else "files"


def tree_file_name(number: int, category: str, seq: int, filename: str) -> str:
    """HH-0004_image1.jpeg. No user text except the (already validated) extension, lower-cased."""
    kind = "image" if category == "images" else "file"
    return f"{ticket_code(number)}_{kind}{seq}{_extension(filename)}"


def next_tree_sequence(existing_keys, category: str) -> int:
    """Next number for one ticket and category: one above the highest already used in that category's folder.
    Keys of other shapes are ignored. Never reuses a number, so a deleted file's number is not handed to another file."""
    highest = 0
    folder = f"/{category}/"
    kind = "image" if category == "images" else "file"
    for key in existing_keys:
        if folder not in key:
            continue
        m = _TREE_NAME.match(key.rsplit("/", 1)[-1])
        if m and m.group("kind") == kind:
            highest = max(highest, int(m.group("n")))
    return highest + 1


class AttachmentRejected(ValueError):
    """The file can't be accepted; the message is safe to show the user."""


def now() -> datetime:
    return datetime.now(timezone.utc)


def safe_filename(name: str | None) -> str:
    """A storage/display-safe name: no directories, no control characters, bounded length, and only the
    characters [A-Za-z0-9._ -()] kept. The extension is preserved so type checks stay meaningful."""
    raw = (name or "").strip()
    raw = PureWindowsPath(PurePosixPath(raw).name).name  # drops any ../ or C:\ path parts either way
    raw = re.sub(r"[^\w.\- ()]", "_", raw, flags=re.ASCII).strip(" .")
    if not raw:
        return "file"
    stem, dot, ext = raw.rpartition(".")
    if not dot:
        return raw[:MAX_FILENAME_LEN]
    keep = max(1, MAX_FILENAME_LEN - len(ext) - 1)
    return f"{(stem or 'file')[:keep]}.{ext}"[:MAX_FILENAME_LEN + 1]


def check_attachment_type(filename: str) -> str:
    """Returns the content type to store for this (already sanitised) filename or raises AttachmentRejected."""
    dot = filename.rfind(".")
    ext = filename[dot:].lower() if dot != -1 else ""
    if ext not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(e.lstrip(".") for e in ALLOWED_EXTENSIONS))
        raise AttachmentRejected(f"'{filename}': this file type isn't allowed. Allowed: {allowed}.")
    return ALLOWED_EXTENSIONS[ext]


def record_event(db: Session, ticket: SupportTicket, actor: str, kind: str, from_value: str | None = None, to_value: str | None = None) -> None:
    # tenant_id must equal the ticket's (the database refuses a mismatch); actor_type is written on purpose (contract rule 1).
    db.add(SupportTicketEvent(ticket_id=ticket.id, tenant_id=ticket.tenant_id, actor=actor or "System", actor_type="tenant", kind=kind, from_value=from_value, to_value=to_value))


def ticket_event_data(ticket: SupportTicket, **extra) -> dict:
    """Webhook payload for ticket.* events. Deliberately small: no description/comment bodies' internal notes
    and no attachments, only what a Slack/WhatsApp alert or a CRM task needs."""
    data = {
        "ticket": {
            "id": str(ticket.id),
            "number": ticket.number,
            "subject": ticket.subject,
            "client": ticket.client,
            "category": ticket.category,
            "priority": ticket.priority,
            "status": ticket.status,
            "reportedBy": ticket.reported_by,
            "assignedTo": ticket.assigned_to,
            "relatedCallId": str(ticket.related_call_id) if ticket.related_call_id else None,
            "relatedAgentId": str(ticket.related_agent_id) if ticket.related_agent_id else None,
            "createdAt": ticket.created_at.isoformat() if ticket.created_at else None,
            "updatedAt": ticket.updated_at.isoformat() if ticket.updated_at else None,
        }
    }
    data.update(extra)
    return data


def emit(db: Session, event_type: str, ticket: SupportTicket, **extra) -> None:
    ie.emit_ticket_event(db, event_type, ticket_event_data(ticket, **extra), ticket.tenant_id)


def new_id() -> uuid.UUID:
    return uuid.uuid4()
