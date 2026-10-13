import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class PlaygroundMessageOut(CamelModel):
    role: str
    content: str


class PlaygroundSessionSummary(CamelModel):
    """List-view shape — no messages payload, keeps the History tab cheap to load."""

    id: uuid.UUID
    message_count: int
    preview: str
    created_at: datetime
    updated_at: datetime


class PlaygroundSessionOut(PlaygroundSessionSummary):
    messages: list[PlaygroundMessageOut]


class PlaygroundSessionListResponse(CamelModel):
    sessions: list[PlaygroundSessionSummary]
