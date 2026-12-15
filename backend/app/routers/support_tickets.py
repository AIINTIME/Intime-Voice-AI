"""Customer Support: tickets, conversation (replies + internal notes), attachments, activity log.

There is no user login yet, so people are plain names sent by the UI; every ticket still carries
`created_by_type` so a client-facing view can be added once login exists (filter by client, hide notes)."""

import uuid
from collections import defaultdict
from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.support_ticket import SupportTicket, SupportTicketAttachment, SupportTicketComment, SupportTicketEvent
from app.schemas.support_ticket import (
    CommentCreate,
    TicketAttachmentOut,
    TicketCommentOut,
    TicketCreate,
    TicketDetail,
    TicketEventOut,
    TicketList,
    TicketStats,
    TicketSummary,
    TicketUpdate,
)
from app.services import integration_events as ie
from app.services import s3_storage, storage
from app.services import support_tickets as st
from app.services.tenancy import Context, get_context, get_scoped, require_page, scope, stamp_new

# Customer Support page. Every route needs a login and the page, and only touches this tenant's tickets (a User: only those
# assigned to or created by them; comments, attachments and the activity log follow their ticket).
router = APIRouter(prefix="/api/support", tags=["support"], dependencies=[Depends(require_page("customer_support.main"))])

OVERDUE_AFTER = timedelta(days=3)  # an open ticket nobody touched for this long counts as overdue
READ_CHUNK = 1024 * 1024


def _live(stmt):
    """Skip soft-deleted tickets. Tickets are never hard deleted (the Super Admin app relies on the same rule)."""
    return stmt.where(SupportTicket.deleted_at.is_(None))


def _get_ticket(db: Session, ticket_id: uuid.UUID, ctx: Context) -> SupportTicket:
    ticket = get_scoped(db, SupportTicket, ticket_id, ctx)
    if ticket is None or ticket.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


def _counts(db: Session, ids: list[uuid.UUID]) -> tuple[dict, dict]:
    comments = dict(db.execute(select(SupportTicketComment.ticket_id, func.count()).where(SupportTicketComment.ticket_id.in_(ids)).group_by(SupportTicketComment.ticket_id)).all()) if ids else {}
    files = dict(db.execute(select(SupportTicketAttachment.ticket_id, func.count()).where(SupportTicketAttachment.ticket_id.in_(ids)).group_by(SupportTicketAttachment.ticket_id)).all()) if ids else {}
    return comments, files


def _summary(t: SupportTicket, comments: int, files: int) -> TicketSummary:
    out = TicketSummary.model_validate(t)
    out.comment_count, out.attachment_count = comments, files
    return out


def _detail(db: Session, t: SupportTicket) -> TicketDetail:
    comments = db.scalars(select(SupportTicketComment).where(SupportTicketComment.ticket_id == t.id).order_by(SupportTicketComment.created_at)).all()
    files = db.scalars(select(SupportTicketAttachment).where(SupportTicketAttachment.ticket_id == t.id).order_by(SupportTicketAttachment.created_at)).all()
    events = db.scalars(select(SupportTicketEvent).where(SupportTicketEvent.ticket_id == t.id).order_by(SupportTicketEvent.created_at.desc())).all()
    by_comment: dict = defaultdict(list)
    ticket_level = []
    for f in files:
        (by_comment[f.comment_id] if f.comment_id else ticket_level).append(TicketAttachmentOut.model_validate(f))
    base = _summary(t, len(comments), len(files))
    return TicketDetail(
        **base.model_dump(),
        description=t.description,
        attachments=ticket_level,
        comments=[TicketCommentOut(**TicketCommentOut.model_validate(c).model_dump(exclude={"attachments"}), attachments=by_comment.get(c.id, [])) for c in comments],
        events=[TicketEventOut.model_validate(e) for e in events],
    )


def _stats(db: Session, ctx: Context) -> TicketStats:
    n = st.now()
    open_filter = SupportTicket.status.notin_(st.CLOSED_STATUSES)
    open_count = db.scalar(_live(scope(select(func.count()).select_from(SupportTicket), SupportTicket, ctx)).where(open_filter)) or 0
    overdue = db.scalar(
        _live(scope(select(func.count()).select_from(SupportTicket), SupportTicket, ctx)).where(open_filter, or_(SupportTicket.priority == "urgent", SupportTicket.updated_at < n - OVERDUE_AFTER))
    ) or 0
    resolved_week = db.scalar(_live(scope(select(func.count()).select_from(SupportTicket), SupportTicket, ctx)).where(SupportTicket.resolved_at >= n - timedelta(days=7))) or 0
    rows = db.execute(_live(scope(select(SupportTicket.created_at, SupportTicket.resolved_at), SupportTicket, ctx)).where(SupportTicket.resolved_at >= n - timedelta(days=30))).all()
    hours = [(r - c).total_seconds() / 3600 for c, r in rows if r and c]
    return TicketStats(open_tickets=open_count, urgent_overdue=overdue, resolved_this_week=resolved_week, avg_resolution_hours=round(sum(hours) / len(hours), 1) if hours else None)


@router.get("/tickets", response_model=TicketList)
def list_tickets(
    status: str | None = None,
    priority: str | None = None,
    client: str | None = None,
    assignee: str | None = None,
    q: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=200, ge=1, le=500),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    stmt = _live(scope(select(SupportTicket), SupportTicket, ctx)).order_by(SupportTicket.updated_at.desc()).limit(limit)
    if status:
        stmt = stmt.where(SupportTicket.status == status)
    if priority:
        stmt = stmt.where(SupportTicket.priority == priority)
    if client:
        stmt = stmt.where(SupportTicket.client == client)
    if assignee:
        stmt = stmt.where(SupportTicket.assigned_to == assignee)
    if q and q.strip():
        term = q.strip()
        stmt = stmt.where(or_(SupportTicket.subject.ilike(f"%{term}%"), cast(SupportTicket.number, String).ilike(f"%{term.lstrip('#')}%")))
    rows = db.scalars(stmt).all()
    comments, files = _counts(db, [r.id for r in rows])
    clients = [c for (c,) in db.execute(_live(scope(select(SupportTicket.client), SupportTicket, ctx)).where(SupportTicket.client.is_not(None)).distinct().order_by(SupportTicket.client)).all()]
    # Clients also come from agents, so a client with no ticket yet can still be picked in New Ticket.
    for (c,) in db.execute(scope(select(Agent.client), Agent, ctx).where(Agent.client.is_not(None)).distinct()).all():
        if c and c not in clients:
            clients.append(c)
    assignees = [a for (a,) in db.execute(_live(scope(select(SupportTicket.assigned_to), SupportTicket, ctx)).where(SupportTicket.assigned_to.is_not(None)).distinct().order_by(SupportTicket.assigned_to)).all()]
    return TicketList(
        tickets=[_summary(r, comments.get(r.id, 0), files.get(r.id, 0)) for r in rows],
        stats=_stats(db, ctx),
        clients=sorted(clients),
        assignees=assignees,
    )


@router.post("/tickets", response_model=TicketDetail, status_code=201)
def create_ticket(payload: TicketCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    subject = payload.subject.strip()
    if not subject:
        raise HTTPException(status_code=422, detail="Give the ticket a subject")
    if payload.related_call_id and get_scoped(db, Call, payload.related_call_id, ctx) is None:
        raise HTTPException(status_code=422, detail="The related call doesn't exist")
    if payload.related_agent_id and get_scoped(db, Agent, payload.related_agent_id, ctx) is None:
        raise HTTPException(status_code=422, detail="The related agent doesn't exist")
    ticket = stamp_new(ctx, SupportTicket(
        subject=subject,
        description=payload.description.strip(),
        client=(payload.client or "").strip() or None,
        category=payload.category,
        priority=payload.priority,
        status="open",
        reported_by=payload.reported_by.strip(),
        assigned_to=(payload.assigned_to or "").strip() or None,
        related_call_id=payload.related_call_id,
        related_agent_id=payload.related_agent_id,
        created_by_type="staff",
        updated_at=st.now(),
    ))
    db.add(ticket)
    db.flush()  # assigns id + number
    st.record_event(db, ticket, payload.created_by, "created", None, ticket.priority)
    db.refresh(ticket)
    st.emit(db, ie.EVENT_TICKET_CREATED, ticket)
    db.commit()
    db.refresh(ticket)
    return _detail(db, ticket)


@router.get("/tickets/{ticket_id}", response_model=TicketDetail)
def get_ticket(ticket_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    return _detail(db, _get_ticket(db, ticket_id, ctx))


@router.patch("/tickets/{ticket_id}", response_model=TicketDetail)
def update_ticket(ticket_id: uuid.UUID, payload: TicketUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    ticket = _get_ticket(db, ticket_id, ctx)
    actor = payload.updated_by.strip() or "Staff"
    changes: dict[str, dict] = {}

    def change(field: str, kind: str, new):
        old = getattr(ticket, field)
        if new == old:
            return
        setattr(ticket, field, new)
        st.record_event(db, ticket, actor, kind, old, new)
        changes[kind] = {"from": old, "to": new}

    if payload.subject is not None:
        subject = payload.subject.strip()
        if not subject:
            raise HTTPException(status_code=422, detail="Give the ticket a subject")
        change("subject", "subject", subject)
    if payload.description is not None:
        # The text can be long and the activity log is shown to the Super Admin too, so the log keeps only the lengths, never the text.
        new_description = payload.description.strip()
        old_description = ticket.description
        if new_description != old_description:
            ticket.description = new_description
            st.record_event(db, ticket, actor, "description", f"{len(old_description)} characters", f"{len(new_description)} characters")
            changes["description"] = {"from": None, "to": None}  # webhook: say that it changed, never send the text
    if payload.status is not None:
        before_closed = ticket.status in st.CLOSED_STATUSES
        change("status", "status", payload.status)
        if "status" in changes:
            now_closed = ticket.status in st.CLOSED_STATUSES
            if now_closed and ticket.resolved_at is None:
                ticket.resolved_at = st.now()
            elif before_closed and not now_closed:
                ticket.resolved_at = None  # reopened
    if payload.priority is not None:
        change("priority", "priority", payload.priority)
    if payload.category is not None:
        change("category", "category", payload.category)
    if payload.clear_assignee:
        change("assigned_to", "assignee", None)
    elif payload.assigned_to is not None:
        change("assigned_to", "assignee", payload.assigned_to.strip() or None)

    if changes:
        ticket.updated_at = st.now()
        st.emit(db, ie.EVENT_TICKET_UPDATED, ticket, changes=changes)
        db.commit()
        db.refresh(ticket)
    return _detail(db, ticket)


@router.post("/tickets/{ticket_id}/comments", response_model=TicketDetail, status_code=201)
def add_comment(ticket_id: uuid.UUID, payload: CommentCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    ticket = _get_ticket(db, ticket_id, ctx)
    body = payload.body.strip()
    if not body:
        raise HTTPException(status_code=422, detail="Write a message first")
    author = payload.author.strip() or "Staff"
    comment = SupportTicketComment(
        ticket_id=ticket.id, tenant_id=ticket.tenant_id, author=author, author_user_id=ctx.user.id,
        sender_type="tenant", body=body, is_internal_note=payload.is_internal_note,
    )
    db.add(comment)
    db.flush()
    st.record_event(db, ticket, author, "note" if payload.is_internal_note else "comment", None, None)
    ticket.updated_at = st.now()
    if not payload.is_internal_note:
        if ticket.status in st.CLOSED_STATUSES:  # a public reply on a finished ticket reopens it
            st.record_event(db, ticket, author, "status", ticket.status, "open")
            ticket.status, ticket.resolved_at = "open", None
        # Internal notes are never sent anywhere outside the app.
        st.emit(db, ie.EVENT_TICKET_COMMENTED, ticket, comment={"id": str(comment.id), "author": author, "body": body[:500]})
    db.commit()
    db.refresh(ticket)
    return _detail(db, ticket)


@router.post("/tickets/{ticket_id}/attachments", response_model=TicketDetail, status_code=201)
async def upload_attachments(
    ticket_id: uuid.UUID,
    files: list[UploadFile] = File(...),
    comment_id: uuid.UUID | None = Form(default=None),
    uploaded_by: str = Form(default="Staff"),
    db: Session = Depends(get_db), ctx: Context = Depends(get_context),
):
    """All-or-nothing: every file is checked (type, size, 20MB total on the ticket) before any is stored."""
    ticket = _get_ticket(db, ticket_id, ctx)
    if comment_id is not None:
        c = db.get(SupportTicketComment, comment_id)
        if c is None or c.ticket_id != ticket.id:
            raise HTTPException(status_code=422, detail="That comment doesn't belong to this ticket")
    used = db.scalar(select(func.coalesce(func.sum(SupportTicketAttachment.size_bytes), 0)).where(SupportTicketAttachment.ticket_id == ticket.id)) or 0
    remaining = st.MAX_ATTACHMENT_BYTES - used

    staged: list[tuple[str, str, bytes]] = []
    taken = 0
    for f in files:
        name = st.safe_filename(f.filename)
        try:
            content_type = st.check_attachment_type(name)
        except st.AttachmentRejected as e:
            raise HTTPException(status_code=422, detail=str(e))
        chunks, size = [], 0
        while True:
            chunk = await f.read(READ_CHUNK)
            if not chunk:
                break
            size += len(chunk)
            if taken + size > remaining:  # stop reading as soon as the limit is crossed - never buffer a huge upload
                raise HTTPException(status_code=413, detail=f"Attachments are limited to {st.MAX_ATTACHMENT_BYTES // (1024 * 1024)}MB per ticket")
            chunks.append(chunk)
        if size == 0:
            raise HTTPException(status_code=422, detail=f"'{name}' is empty")
        taken += size
        staged.append((name, content_type, b"".join(chunks)))

    use_tree = settings.ticket_attachment_layout == "tenant_tree"
    next_seq: dict[str, int] = {}
    if use_tree:
        # Number the files per ticket and category. The ticket row is locked until the commit, so two uploads to one ticket
        # (two workers, two tabs) can never be handed the same number. Numbers are never reused after a delete.
        db.execute(select(SupportTicket.id).where(SupportTicket.id == ticket.id).with_for_update())
        existing = db.scalars(select(SupportTicketAttachment.storage_key).where(SupportTicketAttachment.ticket_id == ticket.id)).all()
        next_seq = {c: st.next_tree_sequence(existing, c) for c in st.ATTACHMENT_CATEGORIES}

    saved_keys: list[str] = []
    try:
        for name, content_type, data in staged:
            att_id = st.new_id()
            tree = None
            if use_tree:
                category = st.attachment_category(name)
                tree = (category, st.tree_file_name(ticket.number, category, next_seq[category], name))
                next_seq[category] += 1
            key = storage.save_ticket_attachment(ticket.id, att_id, name, data, tenant_id=ticket.tenant_id, tree=tree)
            saved_keys.append(key)
            db.add(SupportTicketAttachment(id=att_id, ticket_id=ticket.id, tenant_id=ticket.tenant_id, comment_id=comment_id, filename=name, content_type=content_type, size_bytes=len(data), storage_key=key))
        st.record_event(db, ticket, uploaded_by.strip() or "Staff", "attachment", None, ", ".join(n for n, _, _ in staged)[:300])
        ticket.updated_at = st.now()
        db.commit()
    except Exception:
        db.rollback()
        for key in saved_keys:
            storage.delete_ticket_attachment(key)
        raise HTTPException(status_code=500, detail="Couldn't store the attachment. Nothing was saved.")
    db.refresh(ticket)
    return _detail(db, ticket)


@router.get("/attachments/{attachment_id}/link")
def attachment_link(attachment_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """What the browser opens for an attachment. A plain link cannot carry the login token, so the app asks here first:
    a file in S3 comes back as a short-lived presigned link; `url` is null for a file kept on the server itself, which the
    app then downloads from the route below with its token."""
    att = get_scoped(db, SupportTicketAttachment, attachment_id, ctx)
    if att is None:
        raise HTTPException(status_code=404, detail="Attachment not found")
    if not storage.is_s3_ticket_key(att.storage_key):
        return {"url": None}
    url = s3_storage.presigned_recording_url(att.storage_key, download_filename=att.filename)
    if not url:
        raise HTTPException(status_code=502, detail="The file store isn't reachable right now")
    return {"url": url}


@router.get("/attachments/{attachment_id}")
def download_attachment(attachment_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    att = get_scoped(db, SupportTicketAttachment, attachment_id, ctx)
    if att is None:
        raise HTTPException(status_code=404, detail="Attachment not found")
    if storage.is_s3_ticket_key(att.storage_key):
        url = s3_storage.presigned_recording_url(att.storage_key, download_filename=att.filename)
        if not url:
            raise HTTPException(status_code=502, detail="The file store isn't reachable right now")
        return RedirectResponse(url)
    path = Path(att.storage_key)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="The file is no longer available")
    # Always a download (never rendered in the browser) and never content-sniffed.
    return FileResponse(path, media_type=att.content_type, filename=att.filename, content_disposition_type="attachment", headers={"X-Content-Type-Options": "nosniff"})
