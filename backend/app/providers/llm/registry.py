"""The old hardcoded LLM catalog, kept ONLY so GET /api/providers still answers. Nothing builds a client from it any more: the clients
are built from the Super Admin's registry (app/services/llm_resolver.py, app/services/llm_text.py), never from the server's own keys."""

from app.config import settings

# id -> (label, has key, has an adapter implemented below). "configured" in the API response
# requires BOTH — a key with no adapter (or vice versa) must still show as unavailable, or the
# dropdown would offer an option that fails the moment someone picks it.
_HAS_ADAPTER = {
    "openai-gpt-4o",
    "openai-gpt-4o-mini",
    "gemini-2.5-flash",
    "claude-sonnet-5",
    "claude-haiku-4-5",
    "claude-opus-5",
    "groq-gpt-oss-120b",
    "groq-gpt-oss-20b",
    "openrouter",
}

CATALOG: dict[str, dict] = {
    "openai-gpt-4o": {"label": "OpenAI — GPT-4o", "configured": bool(settings.openai_api_key)},
    "openai-gpt-4o-mini": {"label": "OpenAI — GPT-4o mini", "configured": bool(settings.openai_api_key)},
    "gemini-2.5-flash": {"label": "Google — Gemini 2.5 Flash", "configured": bool(settings.gemini_api_key)},
    "claude-sonnet-5": {"label": "Anthropic — Claude Sonnet 5", "configured": bool(settings.anthropic_api_key)},
    "claude-haiku-4-5": {"label": "Anthropic — Claude Haiku 4.5", "configured": bool(settings.anthropic_api_key)},
    "claude-opus-5": {"label": "Anthropic — Claude Opus 5", "configured": bool(settings.anthropic_api_key)},
    "groq-gpt-oss-120b": {"label": "Groq — GPT-OSS 120B", "configured": bool(settings.groq_api_key)},
    "groq-gpt-oss-20b": {"label": "Groq — GPT-OSS 20B", "configured": bool(settings.groq_api_key)},
    # OpenRouter is itself a router over many underlying models selected via its own `model`
    # string (e.g. "anthropic/claude-3.5-sonnet") — exposed here as one catalog entry with a
    # sensible default rather than one entry per model it can reach, consistent with treating it
    # as a single vendor the way every other entry here is one vendor/model pair.
    "openrouter": {"label": "OpenRouter", "configured": bool(settings.openrouter_api_key)},
}
for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER

def list_providers() -> list[dict]:
    return [{"id": pid, **meta} for pid, meta in CATALOG.items()]
