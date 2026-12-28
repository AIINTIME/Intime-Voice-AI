import uuid
from datetime import datetime
from typing import Any

from pydantic import Field

from app.schemas.base import CamelModel


class PublishVersionRequest(CamelModel):
    notes: str | None = Field(default=None, max_length=300)  # older, longer notes still read back: only new ones are limited
    # At the version limit: the oldest version number(s) the person confirmed may be permanently deleted to make room.
    replace_versions: list[int] | None = None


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
    session_id: uuid.UUID | None = None  # None = start a new playground session


class TestChatResponse(CamelModel):
    reply: str
    used_version: int | None
    llm_provider: str | None
    session_id: uuid.UUID


class TestCallTokenResponse(CamelModel):
    """Connection info for a real-time voice test of the agent's *published* configuration —
    a browser joins a real LiveKit room (over WebRTC, no phone/SIP leg at all) that the same
    production worker (app/livekit/worker.py) is explicitly dispatched into, so this exercises
    the exact STT/LLM/TTS/interruption/noise-cancellation pipeline a real call would, without
    placing one. See app/routers/agents.py::create_test_call_token."""

    url: str
    token: str
    room_name: str
