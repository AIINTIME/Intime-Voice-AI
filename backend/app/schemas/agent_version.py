import uuid
from datetime import datetime
from typing import Any

from app.schemas.base import CamelModel


class PublishVersionRequest(CamelModel):
    notes: str | None = None


class AgentVersionSummary(CamelModel):
    """List-view shape — no snapshot payload, keeps the version dropdown cheap to load."""

    id: uuid.UUID
    version_number: int
    notes: str | None
    created_at: datetime
    is_live: bool = False


class AgentVersionDetail(AgentVersionSummary):
    snapshot: dict[str, Any]


class AgentVersionListResponse(CamelModel):
    versions: list[AgentVersionSummary]


class TestChatMessage(CamelModel):
    role: str  # "user" | "assistant"
    content: str


class TestChatRequest(CamelModel):
    messages: list[TestChatMessage]


class TestChatResponse(CamelModel):
    reply: str
    used_version: int | None
    llm_provider: str | None
