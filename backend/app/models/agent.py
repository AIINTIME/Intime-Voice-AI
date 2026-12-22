import uuid
from datetime import datetime

from sqlalchemy import ARRAY, JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.tenant import CreatedByMixin, TenantMixin


class Agent(TenantMixin, CreatedByMixin, Base):
    __tablename__ = "agents"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    # Optional since the builder's Basic Settings tab was reduced to the prompt editor — an
    # agent no longer has anywhere to capture a client at creation time. Mirrors the same
    # relaxation already made for Contacts in c9f1a2b3d4e5.
    client: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    industry: Mapped[str | None] = mapped_column(String, nullable=True)
    type: Mapped[str] = mapped_column(String, server_default="inbound", nullable=False)
    status: Mapped[str] = mapped_column(String, server_default="draft", nullable=False)
    # Soft-delete marker. Deleting an agent can't be a real row delete — agents.id is referenced
    # by agent_versions/agent_knowledge_collections (no ondelete) and by calls/scheduled_calls
    # (which should keep showing the agent's real name in history, just marked deleted, not lose
    # it to a nulled-out foreign key). Set by app/routers/agents.py::delete_agent; list_agents
    # filters these out, get_agent 404s on them, and app/routers/calls.py renders
    # "{name} (Deleted)" for a call whose agent has this set.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Historical column from when a second, parallel "custom" calling engine existed
    # (app/services/conversation_turn.py, since removed) — every agent runs on "livekit" now, and
    # nothing branches on this value anymore (app/routers/agents.py::_auto_select_realtime_engine
    # always writes "livekit"). Kept rather than dropped via migration since a column nothing
    # reads is zero risk; the DB default still says "custom" only because that predates removal.
    realtime_engine: Mapped[str] = mapped_column(String, server_default="custom", nullable=False)

    # Wizard-only identity fields (New Agent modal step 1) — previously captured in the wizard
    # but never persisted anywhere the builder tabs could read them back.
    designation: Mapped[str | None] = mapped_column(String, nullable=True)
    company_name: Mapped[str | None] = mapped_column(String, nullable=True)
    company_description: Mapped[str | None] = mapped_column(String, nullable=True)
    languages: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    primary_language: Mapped[str | None] = mapped_column(String, nullable=True)
    gender: Mapped[str | None] = mapped_column(String, nullable=True)
    tone: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    call_goal: Mapped[str | None] = mapped_column(String, nullable=True)

    # Prompt tab
    system_prompt: Mapped[str | None] = mapped_column(String, nullable=True)
    persona_name: Mapped[str | None] = mapped_column(String, nullable=True)
    persona_tone: Mapped[str | None] = mapped_column(String, nullable=True)

    # LLM tab
    llm_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    llm_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    temperature: Mapped[float | None] = mapped_column(Float, server_default="0.3")
    max_tokens: Mapped[int | None] = mapped_column(Integer, server_default="512")

    # LLM "Advanced Configuration" — per-model tuning surfaced under each primary/fallback select.
    llm_thinking_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    llm_thinking_level: Mapped[str] = mapped_column(String, server_default="low", nullable=False)
    llm_fallback_temperature: Mapped[float] = mapped_column(Float, server_default="0.5", nullable=False)
    llm_fallback_max_tokens: Mapped[int] = mapped_column(Integer, server_default="2048", nullable=False)
    llm_fallback_reasoning_effort: Mapped[str] = mapped_column(String, server_default="low", nullable=False)
    # Blended model routing (app/livekit/model_router.py): "off" (default, one model for every turn), "shadow" (log the
    # tier each turn would get, change nothing), "on" (greetings canned, simple turns on the family's light model).
    llm_routing_mode: Mapped[str] = mapped_column(String, server_default="off", nullable=False)
    # H19 tool guard and price guard (app/guard/): "off" (behaves exactly as before), "shadow" (log what would be
    # blocked, block nothing), "on" (default for new agents: write tools need the caller's yes; numbers need evidence).
    guard_mode: Mapped[str] = mapped_column(String, server_default="on", nullable=False)

    # STT tab
    stt_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    stt_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    stt_language: Mapped[str | None] = mapped_column(String, nullable=True)

    # STT "Advanced Configuration". Language hints bias recognition toward a known set of
    # languages; strict mode restricts recognition to only those, which cuts false detections
    # on code-mixed Indian calls but silently drops anything outside the list.
    stt_language_hints: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    stt_strict_language_hints: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    stt_fallback_language: Mapped[str] = mapped_column(String, server_default="unknown", nullable=False)
    # transcribe | translate | verbatim | translit | codemix
    stt_fallback_mode: Mapped[str] = mapped_column(String, server_default="transcribe", nullable=False)
    stt_fallback_prompt: Mapped[str | None] = mapped_column(String, nullable=True)

    # TTS tab
    tts_primary_voice: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_fallback_voice: Mapped[str | None] = mapped_column(String, nullable=True)
    # The specific voice *within* tts_primary_voice/tts_fallback_voice (each of those selects a
    # vendor/model, e.g. "elevenlabs" or "cartesia-sonic" — this selects a voice id from that
    # vendor's own catalog, e.g. an ElevenLabs voice_id or a Cartesia voice UUID). None means
    # "use that provider's single built-in default voice" — see TTSProvider.list_voices().
    tts_primary_voice_id: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_fallback_voice_id: Mapped[str | None] = mapped_column(String, nullable=True)

    # TTS "Advanced Configuration"
    tts_speaking_rate: Mapped[float] = mapped_column(Float, server_default="1.0", nullable=False)
    tts_temperature: Mapped[float] = mapped_column(Float, server_default="1.0", nullable=False)
    tts_fallback_language: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_emotions: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)

    # Engine (VAD) tab
    # Which detector decides the caller has finished a turn:
    # none | english_vad | multilingual_vad | vad_only | stt_only
    turn_detection_model: Mapped[str] = mapped_column(String, server_default="multilingual_vad", nullable=False)
    barge_in_sensitivity: Mapped[int | None] = mapped_column(Integer, server_default="50")
    # Lowered from 700 (2026-10-29, platform-wide latency fix): this is now purely the fast
    # session-level baseline (see agent_session.py::_resolve_endpointing's docstring) — real
    # per-turn patience for dictation-prone replies (phone numbers, addresses) is handled
    # dynamically by agent_session.py::_apply_content_aware_endpointing instead, so the
    # always-on baseline no longer needs to carry that slack itself.
    endpointing_timeout_ms: Mapped[int | None] = mapped_column(Integer, server_default="400")
    echo_cancellation: Mapped[bool | None] = mapped_column(Boolean, server_default="true")
    # "fixed" uses endpointing_timeout_ms as-is (unchanged default behavior); "dynamic" scales
    # the required silence between endpointing_min_ms/endpointing_max_ms based on how long the
    # caller has been talking — see app/services/vad.py::dynamic_endpointing_ms.
    endpointing_mode: Mapped[str] = mapped_column(String, server_default="fixed", nullable=False)
    endpointing_min_ms: Mapped[int] = mapped_column(Integer, server_default="400", nullable=False)
    # Lowered from 3000 (2026-10-29): this only applies when endpointing_mode is explicitly set
    # to "dynamic" for the whole call — the dictation-specific patience case now has its own,
    # separately-capped profile (agent_session.py::_PATIENT_ENDPOINTING, max 2.0s) that arms only
    # for the one turn that needs it.
    endpointing_max_ms: Mapped[int] = mapped_column(Integer, server_default="1200", nullable=False)
    # Retired (2026-10-29): used to force endpointing_mode to "dynamic" with a wide max_delay for
    # the ENTIRE call, just to protect the rare dictation-style turns — every ordinary short reply
    # paid that same patience cost too. No longer read by agent_session.py::_resolve_endpointing;
    # replaced by _apply_content_aware_endpointing's per-turn, content-aware patience. Column kept,
    # unread, matching this model's established pattern for retired fields (see realtime_engine's
    # own comment above).
    wait_for_more_input: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    # Interruption handling. Plain VAD treats any caller audio as a barge-in, which fires on
    # coughs and "mhm" backchannels; the adaptive path additionally requires the speech to clear
    # both thresholds below before the agent yields the turn.
    adaptive_interruption: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    interruption_min_duration_sec: Mapped[float] = mapped_column(Float, server_default="1.0", nullable=False)
    interruption_min_words: Mapped[int] = mapped_column(Integer, server_default="3", nullable=False)

    # How many seconds of continuous caller silence before the agent reprompts ("Are you still
    # there?") — a second consecutive timeout ends the call (app/livekit/agent_session.py::
    # watch_caller_silence). Previously a single hardcoded platform-wide value
    # (app/config.py::caller_silence_timeout_s, still used as this column's seed default and as
    # the fallback for any pre-existing agent row) — moved to a real per-agent setting since a
    # single fixed 10s value doesn't fit every agent's real STT/LLM/TTS round-trip latency.
    caller_silence_timeout_s: Mapped[float] = mapped_column(Float, server_default="15.0", nullable=False)

    # Noise cancellation: none | ai_coustics_voice_focus | rnnoise
    noise_cancellation_type: Mapped[str] = mapped_column(String, server_default="none", nullable=False)
    noise_cancellation_level: Mapped[int] = mapped_column(Integer, server_default="80", nullable=False)

    # "Enhancements" section (Advanced Settings tab). Every one is off (or 0) by default: an agent that has not ticked them
    # runs exactly as before. pause_resume / acks / interruption_recovery are read by app/dynamics/ (flags.behaviour_enabled);
    # kb_min_score and kb_no_match_rule_enabled by app/livekit/agent_session.py (_kb_search_results, _ground_turn).
    pause_resume_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    acks_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    interruption_recovery_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    kb_min_score: Mapped[float] = mapped_column(Float, server_default="0", nullable=False)  # 0 = off
    kb_no_match_rule_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    # Delivery Style — none of these map to a real LLM/TTS provider parameter (no vendor used in
    # provider_mapping.py exposes a "formality"/"assertiveness"/"verbosity" API knob, confirmed via
    # the same inspect.signature audit that documents each vendor's real kwargs there). Instead each
    # level deterministically expands to a fixed coaching sentence appended to the system prompt in
    # app/livekit/agent_session.py::_apply_delivery_style — see DELIVERY_STYLE_INSTRUCTIONS there.
    formality_level: Mapped[str] = mapped_column(String, server_default="medium", nullable=False)
    assertiveness_level: Mapped[str] = mapped_column(String, server_default="medium", nullable=False)
    verbosity_level: Mapped[str] = mapped_column(String, server_default="medium", nullable=False)

    # Spoken style (PRD §3.45): appends a fixed "speak like a phone counsellor" block to the system
    # prompt, after Delivery Style. Off for every agent until someone switches it on.
    spoken_style_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    # Expressive voice (PRD §3.47): lets the agent write emotion/delivery tags that the voice speaks as
    # expression (Inworld TTS-2, Cartesia, Soniox) or sends a steering note (OpenAI gpt-4o-mini-tts).
    # Off by default; a no-op for voices without support (app/livekit/expressive.py).
    expressive_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    # OpenAI gpt-4o-mini-tts only: the plain-English delivery note ("speak warmly ..."). Empty = built-in default.
    tts_style_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # "Thinking phrases": a short spoken filler ("Hmm, ek second…") played only when the Knowledge
    # Base search is still running after settings.thinking_phrase_delay_s — see
    # app/livekit/thinking_phrases.py. Off by default; custom phrases (one per entry) override the
    # built-in per-language bank. add_column default is server-side so existing agents stay off.
    thinking_phrases_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    thinking_phrases_custom: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)

    # Call / compliance tab
    calling_hours_start: Mapped[str | None] = mapped_column(String, nullable=True)
    calling_hours_end: Mapped[str | None] = mapped_column(String, nullable=True)
    require_dnd_scrub: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    sip_trunk_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    # Outbound working hours — enforced by app/services/scheduler.py before placing a due call.
    # Off by default, which keeps the pre-existing always-on (24/7) dialing behavior.
    restrict_outbound_window: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    outbound_timezone: Mapped[str] = mapped_column(String, server_default="Asia/Kolkata", nullable=False)
    # JSON array of { day, enabled, start, end } — 7 entries, day is "mon".."sun",
    # start/end are "HH:MM" 24h in outbound_timezone. Cross-midnight windows are not supported.
    outbound_hours: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)

    # Post-Call Analysis tab: structured output schema, stored as JSON array of
    # { name, type, required, description, singleSelect, enumValues[] }
    extraction_schema: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    analysis_system_prompt: Mapped[str | None] = mapped_column(String, nullable=True)
    # Generated from system_prompt so the analysis run doesn't have to carry the full agent
    # prompt as context. Regenerated on demand from the builder, never hand-edited.
    agent_prompt_summary: Mapped[str | None] = mapped_column(String, nullable=True)

    # Inbound routing tab, stored as JSON array of { did, routesTo, note }
    inbound_routes: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)

    # Transfers tab. Agent-to-agent transfer (handing a live call to a different AI agent) was
    # removed entirely — UI (add-agent-transfer-modal.tsx, deleted) and API (no longer in
    # AgentBase/AgentUpdate, see app/schemas/agent.py) — only phone/human transfer is a real,
    # supported feature. This column is kept, unread, rather than a drop-column migration: zero
    # risk, matches this model's established pattern for removed features (e.g. realtime_engine).
    # Old shape, for reference only: [{ targetAgentId, toolName, description, speakBeforeTransfer,
    #   speakMessage, preserveChatContext, excludeSystemMessages, customHandoffInstructions }]
    agent_transfers: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    # call_transfers: [{ name, description, destinationMode, phoneNumber, phoneFormat,
    #   extension, handoffMode, sipMethod, displayedCallerId, ringDurationSec,
    #   customSipHeaders: [{key, value}], talkWhileWaiting, talkWhileWaitingMessage }]
    call_transfers: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)

    # Tools tab.
    # Custom webhook tools attached to this agent: [{ toolId, messageBeforeToolRuns, enabled }].
    # The reusable tool definition (name/description/url/parameters) lives in the tools table
    # (see app/models/tool.py) — this is only which of them this agent uses, plus its own
    # pre-call announcement override, mirroring kb_tools' per-agent-override-of-a-shared-thing
    # shape below rather than agent_knowledge_bases' plain join table, since a message-before-
    # tool-runs override has nowhere else to live.
    tool_configs: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    # mcp_servers: [{ name, url, timeoutMs, headers: [{key, value}], messageBeforeToolRuns, enabled }]
    mcp_servers: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    # kb_tools holds per-collection retrieval tuning only. Which collections a live call actually
    # searches is still the agent_knowledge_collections join table (see the attach/detach
    # endpoints) — app/services/prompt_context.py::retrieve_kb_context reads that, not this column.
    # kb_tools: [{ collectionId, toolDescription, messageBeforeToolRuns, resultsPerSearch,
    #   semanticWeight, keywordWeight, enabled }]
    kb_tools: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)

    # Background Audio tab, wired into real calls via app/livekit/agent_session.py's
    # build_background_audio (a real livekit.agents.voice.BackgroundAudioPlayer). audioType is
    # "ambient" (continuous loop) or "thinking" (plays only while the agent is composing a reply);
    # audioClip names a real bundled clip from app/schemas/background_audio.py's CLIP_CATALOG.
    # [{ audioType, audioClip, volume, probability }] — probability picks one clip per call, when
    # multiple configs of the same audioType are present.
    background_audio_configs: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    # background_audio_enabled removed from the API (no master toggle — an empty configs list is
    # itself "off") and background_audio_url/background_audio_volume are the pre-multi-config
    # single-track form, now unread by both the UI and the live-call code below: kept as columns,
    # unused, rather than a drop-column migration, matching this model's established pattern for
    # removed fields (e.g. realtime_engine, agent_transfers).
    background_audio_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    background_audio_url: Mapped[str | None] = mapped_column(String, nullable=True)
    background_audio_volume: Mapped[float] = mapped_column(Float, server_default="0.3", nullable=False)

    # Advanced Analytics tab — post-call quality scoring configuration. default_evaluator_id is a
    # real FK since 2026-10-14 (previously a plain, never-populated string placeholder) — see
    # app/services/evaluation.py for how auto_evaluate_calls/evaluation_sample_percentage/
    # evaluation_min_call_duration_sec are actually enforced in call_finalizer.py.
    advanced_analytics_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    default_evaluator_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("evaluators.id", ondelete="SET NULL"), nullable=True
    )
    auto_evaluate_calls: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    evaluation_sample_percentage: Mapped[int] = mapped_column(Integer, server_default="100", nullable=False)
    evaluation_min_call_duration_sec: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    auto_evaluate_playground_sessions: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    # Wizard-only fields carried through so the builder tabs stop losing data
    welcome_message: Mapped[str | None] = mapped_column(String, nullable=True)
    guardrails: Mapped[str | None] = mapped_column(String, nullable=True)
    conversation_flow: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    closing_line: Mapped[str | None] = mapped_column(String, nullable=True)
    hangup_prompt: Mapped[str | None] = mapped_column(String, nullable=True)

    live_version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    calls: Mapped[list["Call"]] = relationship(back_populates="agent")  # noqa: F821
