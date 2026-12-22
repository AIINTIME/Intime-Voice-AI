"""Which agent builder tab owns each agent setting.

The builder saves every tab through one request (`PATCH /api/agents/{id}`), so the server cannot tell from the route which tab a
change belongs to. This map says it. When the platform (Super Admin application) lowers a tab to View for a company, the server
refuses a save that touches any setting of that tab (app/routers/agents.py), even if the request skips the screen.

Rules:
  * Every field of `AgentBase` and `AgentUpdate` is in exactly one place below. tests/test_agent_tab_caps.py fails when a new field is
    in none of them, so a new setting cannot slip past a locked tab.
  * A setting that has no control on screen yet (for example the welcome message) is filed under the tab it belongs to by meaning,
    so it is locked with that tab.
  * HEADER_FIELDS are the name and category in the agent header, and the telephony links. They belong to no tab: the Agents
    sub-page level governs them.
  * SERVER_MANAGED_FIELDS are never taken from the client.

Names are the snake_case names of `AgentUpdate` (what `model_dump()` returns).
"""

from app.models.catalogue import (
    TAB_ADVANCED,
    TAB_ANALYTICS,
    TAB_BACKGROUND,
    TAB_BASIC,
    TAB_POST_CALL,
    TAB_TOOLS,
    TAB_TRANSFERS,
    TAB_VOICE,
)

TAB_FIELDS: dict[str, frozenset[str]] = {
    # Main prompt, language, and the profile and persona text around it.
    TAB_BASIC: frozenset({
        "system_prompt", "primary_language", "languages", "gender", "tone", "call_goal", "persona_name", "persona_tone",
        "designation", "company_name", "company_description",
        "welcome_message", "guardrails", "conversation_flow", "closing_line", "hangup_prompt",
    }),
    # Language model, speech to text and voice, primary and fallback.
    TAB_VOICE: frozenset({
        "llm_primary", "llm_fallback", "temperature", "max_tokens", "llm_thinking_enabled", "llm_thinking_level",
        "llm_fallback_temperature", "llm_fallback_max_tokens", "llm_fallback_reasoning_effort", "llm_routing_mode", "guard_mode",
        "stt_primary", "stt_fallback", "stt_language", "stt_language_hints", "stt_strict_language_hints",
        "stt_fallback_language", "stt_fallback_mode", "stt_fallback_prompt",
        "tts_primary_voice", "tts_fallback_voice", "tts_primary_voice_id", "tts_fallback_voice_id",
        "tts_speaking_rate", "tts_temperature", "tts_fallback_language", "tts_emotions",
    }),
    # Tools, MCP servers and Knowledge Base tools. (The knowledge-collections attach and detach routes belong here too.)
    TAB_TOOLS: frozenset({"tool_configs", "mcp_servers", "kb_tools"}),
    TAB_TRANSFERS: frozenset({"call_transfers"}),
    # Turn detection, interruption, silence, noise, delivery style, thinking phrases, outbound working hours.
    TAB_ADVANCED: frozenset({
        "turn_detection_model", "barge_in_sensitivity", "endpointing_timeout_ms", "echo_cancellation", "endpointing_mode",
        "endpointing_min_ms", "endpointing_max_ms", "wait_for_more_input", "adaptive_interruption",
        "interruption_min_duration_sec", "interruption_min_words", "caller_silence_timeout_s",
        "noise_cancellation_type", "noise_cancellation_level",
        "pause_resume_enabled", "acks_enabled", "interruption_recovery_enabled", "kb_min_score", "kb_no_match_rule_enabled",
        "formality_level", "assertiveness_level", "verbosity_level", "spoken_style_enabled", "expressive_enabled", "tts_style_note",
        "thinking_phrases_enabled", "thinking_phrases_custom",
        "calling_hours_start", "calling_hours_end", "require_dnd_scrub", "restrict_outbound_window", "outbound_timezone", "outbound_hours",
    }),
    TAB_BACKGROUND: frozenset({"background_audio_configs", "background_audio_url", "background_audio_volume"}),
    TAB_POST_CALL: frozenset({"extraction_schema", "analysis_system_prompt", "agent_prompt_summary"}),
    TAB_ANALYTICS: frozenset({
        "advanced_analytics_enabled", "default_evaluator_id", "auto_evaluate_calls", "evaluation_sample_percentage",
        "evaluation_min_call_duration_sec", "auto_evaluate_playground_sessions",
    }),
}

# Name and category in the header, the agent type, and the telephony links. Governed by the Agents sub-page level only.
HEADER_FIELDS: frozenset[str] = frozenset({"name", "client", "industry", "type", "sip_trunk_id", "inbound_routes"})

# Never taken from the client: the server derives it.
SERVER_MANAGED_FIELDS: frozenset[str] = frozenset({"realtime_engine"})

TAB_OF_FIELD: dict[str, str] = {field: tab for tab, fields in TAB_FIELDS.items() for field in fields}


def tabs_touched(fields) -> set[str]:
    """The tabs that own at least one of these fields."""
    return {TAB_OF_FIELD[f] for f in fields if f in TAB_OF_FIELD}
