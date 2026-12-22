import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import Field

from app.schemas.base import CamelModel
from app.schemas.call_transfer import CallTransfer

# Shared across AgentBase and AgentUpdate so the two can't drift apart.
ThinkingLevel = Literal["low", "medium", "high"]
RoutingMode = Literal["off", "shadow", "on"]
GuardMode = Literal["off", "shadow", "on"]  # H19 tool guard and price guard (app/guard/)
SttMode = Literal["transcribe", "translate", "verbatim", "translit", "codemix"]
TurnDetectionModel = Literal["none", "english_vad", "multilingual_vad", "vad_only", "stt_only"]
NoiseCancellationType = Literal["none", "ai_coustics_voice_focus", "rnnoise"]
DeliveryLevel = Literal["low", "medium", "high"]


class AgentBase(CamelModel):
    name: str
    client: str | None = None
    industry: str | None = None
    type: Literal["inbound", "outbound"] = "inbound"
    # Historical field — see app/models/agent.py's comment. Always "livekit" in practice now;
    # kept in the schema so AgentOut can still report it, but not user-settable.
    realtime_engine: Literal["custom", "livekit"] = "custom"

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

    # LLM advanced configuration
    llm_thinking_enabled: bool = False
    llm_thinking_level: ThinkingLevel = "low"
    llm_fallback_temperature: float = 0.5
    llm_fallback_max_tokens: int = 2048
    llm_fallback_reasoning_effort: ThinkingLevel = "low"
    # Blended model routing: off | shadow | on (see app/livekit/model_router.py)
    llm_routing_mode: RoutingMode = "off"
    # H19 tool guard and price guard: off | shadow | on (see app/guard/)
    guard_mode: GuardMode = "on"

    # STT tab
    stt_primary: str | None = None
    stt_fallback: str | None = None
    stt_language: str | None = None

    # STT advanced configuration
    stt_language_hints: list[str] = []
    stt_strict_language_hints: bool = False
    stt_fallback_language: str = "unknown"
    stt_fallback_mode: SttMode = "transcribe"
    stt_fallback_prompt: str | None = None

    # TTS tab
    tts_primary_voice: str | None = None
    tts_fallback_voice: str | None = None
    # The specific voice *within* tts_primary_voice/tts_fallback_voice's vendor catalog — None
    # means "use that provider's built-in default voice". See TTSProvider.list_voices().
    tts_primary_voice_id: str | None = None
    tts_fallback_voice_id: str | None = None

    # TTS advanced configuration
    tts_speaking_rate: float = 1.0
    tts_temperature: float = 1.0
    tts_fallback_language: str | None = None
    tts_emotions: list[str] = []

    # Engine (VAD) tab. endpointing_timeout_ms/min_ms/max_ms tightened 2026-10-29 (platform-wide
    # latency fix) — see app/models/agent.py's comment. wait_for_more_input is retired/unread,
    # kept only so existing stored values keep round-tripping through the API.
    turn_detection_model: TurnDetectionModel = "multilingual_vad"
    barge_in_sensitivity: int = 50
    endpointing_timeout_ms: int = 400
    echo_cancellation: bool = True
    endpointing_mode: Literal["fixed", "dynamic"] = "fixed"
    endpointing_min_ms: int = 400
    endpointing_max_ms: int = 1200
    wait_for_more_input: bool = False

    # Interruption handling
    adaptive_interruption: bool = False
    interruption_min_duration_sec: float = 1.0
    interruption_min_words: int = 3

    # Seconds of continuous caller silence before the agent reprompts ("Are you still there?");
    # a second consecutive timeout ends the call (app/livekit/agent_session.py::
    # watch_caller_silence).
    caller_silence_timeout_s: float = 15.0

    # Noise cancellation
    noise_cancellation_type: NoiseCancellationType = "none"
    noise_cancellation_level: int = 80

    # Enhancements section (Advanced Settings tab). All off by default.
    pause_resume_enabled: bool = False
    acks_enabled: bool = False
    interruption_recovery_enabled: bool = False
    kb_min_score: float = Field(default=0.0, ge=0.0, le=10.0)  # 0 = off; the scale is the vector store's own score
    kb_no_match_rule_enabled: bool = False

    # Delivery Style — no real LLM/TTS provider parameter exists for these (see app/models/
    # agent.py's comment); each level deterministically expands into a fixed coaching sentence
    # appended to the system prompt (app/livekit/agent_session.py::_apply_delivery_style).
    formality_level: DeliveryLevel = "medium"
    assertiveness_level: DeliveryLevel = "medium"
    verbosity_level: DeliveryLevel = "medium"

    # Spoken style: fixed "phone counsellor" prompt block, off by default (agent_session.py::_apply_spoken_style)
    spoken_style_enabled: bool = False

    # Expressive voice: emotion/delivery tags (Inworld TTS-2, Cartesia, Soniox) or a steering note
    # (OpenAI gpt-4o-mini-tts); off by default — app/livekit/expressive.py
    expressive_enabled: bool = False
    tts_style_note: str | None = Field(default=None, max_length=600)

    # Thinking phrases (spoken filler while a slow KB search runs) — app/livekit/thinking_phrases.py
    thinking_phrases_enabled: bool = False
    thinking_phrases_custom: list[str] = Field(default_factory=list, max_length=10)

    # Call / compliance tab
    calling_hours_start: str | None = None
    calling_hours_end: str | None = None
    require_dnd_scrub: bool = True
    sip_trunk_id: uuid.UUID | None = None

    # Outbound working hours
    restrict_outbound_window: bool = False
    outbound_timezone: str = "Asia/Kolkata"
    outbound_hours: list[dict[str, Any]] | None = None

    # Post-Call Analysis / routing tabs
    extraction_schema: list[dict[str, Any]] | None = None
    analysis_system_prompt: str | None = None
    agent_prompt_summary: str | None = None
    inbound_routes: list[dict[str, Any]] | None = None

    # Transfers tab. Agent-to-agent transfer was removed (UI and API both) — only phone/human
    # transfer is a real, supported feature. Agent.agent_transfers stays in the DB (unread, zero
    # risk) rather than a drop-column migration, matching this model's established pattern for
    # removed features (see e.g. realtime_engine's own comment).
    call_transfers: list[CallTransfer] | None = None

    # Tools tab
    tool_configs: list[dict[str, Any]] | None = None
    mcp_servers: list[dict[str, Any]] | None = None
    kb_tools: list[dict[str, Any]] | None = None

    # Advanced Analytics tab
    advanced_analytics_enabled: bool = False
    default_evaluator_id: uuid.UUID | None = None
    auto_evaluate_calls: bool = False
    evaluation_sample_percentage: int = 100
    evaluation_min_call_duration_sec: int = 0
    auto_evaluate_playground_sessions: bool = False

    # Wizard-only conversation fields
    welcome_message: str | None = None
    guardrails: str | None = None
    conversation_flow: list[Any] | None = None
    closing_line: str | None = None
    hangup_prompt: str | None = None

    # Background Audio tab. No master enable/disable flag — an empty background_audio_configs
    # list is itself "off", same as mcp_servers/tool_configs having no top-level switch either.
    background_audio_url: str | None = None
    background_audio_volume: float = 0.3
    background_audio_configs: list[dict[str, Any]] | None = None


class AgentCreate(AgentBase):
    pass


class AgentUpdate(CamelModel):
    """All fields optional — every builder tab PATCHes only the fields it owns."""

    name: str | None = None
    client: str | None = None
    industry: str | None = None
    type: Literal["inbound", "outbound"] | None = None
    realtime_engine: Literal["custom", "livekit"] | None = None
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
    llm_thinking_enabled: bool | None = None
    llm_thinking_level: ThinkingLevel | None = None
    llm_fallback_temperature: float | None = None
    llm_fallback_max_tokens: int | None = None
    llm_fallback_reasoning_effort: ThinkingLevel | None = None
    llm_routing_mode: RoutingMode | None = None
    guard_mode: GuardMode | None = None
    stt_primary: str | None = None
    stt_fallback: str | None = None
    stt_language: str | None = None
    stt_language_hints: list[str] | None = None
    stt_strict_language_hints: bool | None = None
    stt_fallback_language: str | None = None
    stt_fallback_mode: SttMode | None = None
    stt_fallback_prompt: str | None = None
    tts_primary_voice: str | None = None
    tts_fallback_voice: str | None = None
    tts_primary_voice_id: str | None = None
    tts_fallback_voice_id: str | None = None
    tts_speaking_rate: float | None = None
    tts_temperature: float | None = None
    tts_fallback_language: str | None = None
    tts_emotions: list[str] | None = None
    turn_detection_model: TurnDetectionModel | None = None
    barge_in_sensitivity: int | None = None
    endpointing_timeout_ms: int | None = None
    echo_cancellation: bool | None = None
    endpointing_mode: Literal["fixed", "dynamic"] | None = None
    endpointing_min_ms: int | None = None
    endpointing_max_ms: int | None = None
    wait_for_more_input: bool | None = None
    adaptive_interruption: bool | None = None
    interruption_min_duration_sec: float | None = None
    interruption_min_words: int | None = None
    caller_silence_timeout_s: float | None = None
    noise_cancellation_type: NoiseCancellationType | None = None
    noise_cancellation_level: int | None = None
    pause_resume_enabled: bool | None = None
    acks_enabled: bool | None = None
    interruption_recovery_enabled: bool | None = None
    kb_min_score: float | None = Field(default=None, ge=0.0, le=10.0)
    kb_no_match_rule_enabled: bool | None = None
    formality_level: DeliveryLevel | None = None
    assertiveness_level: DeliveryLevel | None = None
    verbosity_level: DeliveryLevel | None = None
    spoken_style_enabled: bool | None = None
    expressive_enabled: bool | None = None
    tts_style_note: str | None = Field(default=None, max_length=600)
    thinking_phrases_enabled: bool | None = None
    thinking_phrases_custom: list[str] | None = Field(default=None, max_length=10)
    calling_hours_start: str | None = None
    calling_hours_end: str | None = None
    require_dnd_scrub: bool | None = None
    sip_trunk_id: uuid.UUID | None = None
    restrict_outbound_window: bool | None = None
    outbound_timezone: str | None = None
    outbound_hours: list[dict[str, Any]] | None = None
    extraction_schema: list[dict[str, Any]] | None = None
    analysis_system_prompt: str | None = None
    agent_prompt_summary: str | None = None
    inbound_routes: list[dict[str, Any]] | None = None
    call_transfers: list[CallTransfer] | None = None
    tool_configs: list[dict[str, Any]] | None = None
    mcp_servers: list[dict[str, Any]] | None = None
    kb_tools: list[dict[str, Any]] | None = None
    advanced_analytics_enabled: bool | None = None
    default_evaluator_id: uuid.UUID | None = None
    auto_evaluate_calls: bool | None = None
    evaluation_sample_percentage: int | None = None
    evaluation_min_call_duration_sec: int | None = None
    auto_evaluate_playground_sessions: bool | None = None
    welcome_message: str | None = None
    guardrails: str | None = None
    conversation_flow: list[Any] | None = None
    closing_line: str | None = None
    hangup_prompt: str | None = None
    background_audio_url: str | None = None
    background_audio_volume: float | None = None
    background_audio_configs: list[dict[str, Any]] | None = None


class AgentStatusUpdate(CamelModel):
    status: Literal["draft", "active", "paused"]


class AgentOut(AgentBase):
    id: uuid.UUID
    status: Literal["draft", "active", "paused"]
    live_version: int
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None = None  # set only for agents in the Recycle bin

    # Derived, list-page-friendly fields (frontend's existing Agent type expects these).
    current_published_version: str | None = None
    latest_draft_version: str = ""
    latest_regression_result: Literal["pass", "fail", "never-run"] = "never-run"

    # Server-managed — set via the /knowledge-collections attach/detach endpoints, never
    # written through PATCH /api/agents/{id}.
    knowledge_collection_ids: list[uuid.UUID] = []


class AgentLimitsOut(CamelModel):
    """The company's agent limits (Super Admin, table sa_tenant_agent_config) and what it has used. Both maximums are None when
    `enforced` is false (the limits table is not in this database)."""

    enforced: bool
    max_agents: int | None
    max_versions_per_agent: int | None
    agents_used: int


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
