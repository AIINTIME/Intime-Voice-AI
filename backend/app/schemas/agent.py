import uuid
from datetime import datetime
from typing import Any, Literal

from app.schemas.base import CamelModel


class AgentBase(CamelModel):
    name: str
    client: str
    industry: str | None = None
    type: Literal["inbound", "outbound"] = "inbound"

    # Wizard identity fields
    designation: str | None = None
    company_name: str | None = None
    company_description: str | None = None
    languages: list[str] = []
    primary_language: str | None = None
    gender: str | None = None
    tone: list[str] = []
    call_goal: str | None = None

    # Prompt tab
    system_prompt: str | None = None
    persona_name: str | None = None
    persona_tone: str | None = None

    # LLM tab
    llm_primary: str | None = None
    llm_fallback: str | None = None
    temperature: float = 0.3
    max_tokens: int = 512

    # STT tab
    stt_primary: str | None = None
    stt_fallback: str | None = None
    stt_language: str | None = None

    # TTS tab
    tts_primary_voice: str | None = None
    tts_fallback_voice: str | None = None

    # Engine (VAD) tab
    barge_in_sensitivity: int = 50
    endpointing_timeout_ms: int = 700
    echo_cancellation: bool = True
    endpointing_mode: Literal["fixed", "dynamic"] = "fixed"
    endpointing_min_ms: int = 500
    endpointing_max_ms: int = 3000
    wait_for_more_input: bool = False

    # Call / compliance tab
    calling_hours_start: str | None = None
    calling_hours_end: str | None = None
    require_dnd_scrub: bool = True
    sip_trunk_id: uuid.UUID | None = None

    # Extractions / routing tabs
    extraction_schema: list[dict[str, Any]] | None = None
    inbound_routes: list[dict[str, Any]] | None = None

    # Wizard-only conversation fields
    welcome_message: str | None = None
    guardrails: str | None = None
    conversation_flow: list[Any] | None = None
    closing_line: str | None = None
    hangup_prompt: str | None = None

    # Background Audio tab
    background_audio_enabled: bool = False
    background_audio_url: str | None = None
    background_audio_volume: float = 0.3


class AgentCreate(AgentBase):
    pass


class AgentUpdate(CamelModel):
    """All fields optional — every builder tab PATCHes only the fields it owns."""

    name: str | None = None
    client: str | None = None
    industry: str | None = None
    type: Literal["inbound", "outbound"] | None = None
    designation: str | None = None
    company_name: str | None = None
    company_description: str | None = None
    languages: list[str] | None = None
    primary_language: str | None = None
    gender: str | None = None
    tone: list[str] | None = None
    call_goal: str | None = None
    system_prompt: str | None = None
    persona_name: str | None = None
    persona_tone: str | None = None
    llm_primary: str | None = None
    llm_fallback: str | None = None
    temperature: float | None = None
    max_tokens: int | None = None
    stt_primary: str | None = None
    stt_fallback: str | None = None
    stt_language: str | None = None
    tts_primary_voice: str | None = None
    tts_fallback_voice: str | None = None
    barge_in_sensitivity: int | None = None
    endpointing_timeout_ms: int | None = None
    echo_cancellation: bool | None = None
    endpointing_mode: Literal["fixed", "dynamic"] | None = None
    endpointing_min_ms: int | None = None
    endpointing_max_ms: int | None = None
    wait_for_more_input: bool | None = None
    calling_hours_start: str | None = None
    calling_hours_end: str | None = None
    require_dnd_scrub: bool | None = None
    sip_trunk_id: uuid.UUID | None = None
    extraction_schema: list[dict[str, Any]] | None = None
    inbound_routes: list[dict[str, Any]] | None = None
    welcome_message: str | None = None
    guardrails: str | None = None
    conversation_flow: list[Any] | None = None
    closing_line: str | None = None
    hangup_prompt: str | None = None
    background_audio_enabled: bool | None = None
    background_audio_url: str | None = None
    background_audio_volume: float | None = None


class AgentStatusUpdate(CamelModel):
    status: Literal["draft", "active", "paused"]


class AgentOut(AgentBase):
    id: uuid.UUID
    status: Literal["draft", "active", "paused"]
    live_version: int
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime

    # Derived, list-page-friendly fields (frontend's existing Agent type expects these).
    current_published_version: str | None = None
    latest_draft_version: str = ""
    latest_regression_result: Literal["pass", "fail", "never-run"] = "never-run"

    # Server-managed — set via the /knowledge-collections attach/detach endpoints, never
    # written through PATCH /api/agents/{id}.
    knowledge_collection_ids: list[uuid.UUID] = []


class AgentListResponse(CamelModel):
    agents: list[AgentOut]
    total: int
    page: int
    page_size: int


class AgentAnalyticsOut(CamelModel):
    """Real aggregation over this agent's rows in `calls` — honestly zero/empty until real
    calls exist (blocked on the Vobiz outbound spike as of Phase 1), never fabricated."""

    total_calls: int
    answered_calls: int
    avg_duration_sec: float | None
    last_call_at: datetime | None
    disposition_breakdown: dict[str, int]
