import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.base import CamelModel

TicketCategory = Literal["bug", "billing", "feature-request", "agent-quality", "general"]
TicketPriority = Literal["low", "medium", "high", "urgent"]
TicketStatus = Literal["open", "in-progress", "waiting-on-client", "resolved", "closed"]


class TicketAttachmentOut(CamelModel):
    id: uuid.UUID
    comment_id: uuid.UUID | None
    filename: str
    content_type: str
    size_bytes: int
    created_at: datetime


class TicketCommentOut(CamelModel):
    id: uuid.UUID
    author: str
    body: str
    is_internal_note: bool
    sender_type: str = "tenant"  # tenant = this app, support = the platform's Super Admin
    created_at: datetime
    attachments: list[TicketAttachmentOut] = []


class TicketEventOut(CamelModel):
    id: uuid.UUID
    actor: str
    kind: str
    from_value: str | None
    to_value: str | None
    actor_type: str = "tenant"  # tenant | support
    created_at: datetime


class TicketSummary(CamelModel):
    id: uuid.UUID
    number: int
    subject: str
    client: str | None
    category: str
    priority: str
    status: str
    reported_by: str
    assigned_to: str | None
    related_call_id: uuid.UUID | None
    related_agent_id: uuid.UUID | None
    created_by_type: str
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    last_message_at: datetime | None = None
    comment_count: int = 0
    attachment_count: int = 0


class TicketDetail(TicketSummary):
    description: str
    attachments: list[TicketAttachmentOut] = []  # ticket-level (not tied to a comment)
    comments: list[TicketCommentOut] = []
    events: list[TicketEventOut] = []


class TicketStats(CamelModel):
    open_tickets: int
    urgent_overdue: int
    resolved_this_week: int
    avg_resolution_hours: float | None


class TicketList(CamelModel):
    tickets: list[TicketSummary]
    stats: TicketStats
    clients: list[str]  # distinct client names, for the filter dropdown
    assignees: list[str]


class TicketCreate(CamelModel):
    subject: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=10000)
    client: str | None = Field(default=None, max_length=100)
    category: TicketCategory = "general"
    priority: TicketPriority = "medium"
    reported_by: str = Field(default="", max_length=200)
    assigned_to: str | None = Field(default=None, max_length=100)
    related_call_id: uuid.UUID | None = None
    related_agent_id: uuid.UUID | None = None
    created_by: str = Field(default="Staff", max_length=100)  # who is filing it (becomes the activity actor)


class TicketUpdate(CamelModel):
    # Same limits as TicketCreate. A blank subject is refused: a ticket always keeps a title.
    subject: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    status: TicketStatus | None = None
    priority: TicketPriority | None = None
    category: TicketCategory | None = None
    assigned_to: str | None = Field(default=None, max_length=100)
    clear_assignee: bool = False
    updated_by: str = Field(default="Staff", max_length=100)


class CommentCreate(CamelModel):
    body: str = Field(min_length=1, max_length=10000)
    is_internal_note: bool = False
    author: str = Field(default="Staff", max_length=100)
