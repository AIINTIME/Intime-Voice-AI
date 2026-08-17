from app.config import settings
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.base import LLMProvider
from app.providers.llm.claude_llm import ClaudeLLM
from app.providers.llm.gemini_llm import GeminiLLM
from app.providers.llm.openai_llm import OpenAILLM

# id -> (label, has key, has an adapter implemented below). "configured" in the API response
# requires BOTH — a key with no adapter (or vice versa) must still show as unavailable, or the
# dropdown would offer an option that fails the moment someone picks it.
_HAS_ADAPTER = {"openai-gpt-4o", "openai-gpt-4o-mini", "gemini-2.5-flash", "claude-sonnet-5"}

CATALOG: dict[str, dict] = {
    "openai-gpt-4o": {"label": "OpenAI — GPT-4o", "configured": bool(settings.openai_api_key)},
    "openai-gpt-4o-mini": {"label": "OpenAI — GPT-4o mini", "configured": bool(settings.openai_api_key)},
    "gemini-2.5-flash": {"label": "Google — Gemini 2.5 Flash", "configured": bool(settings.gemini_api_key)},
    "claude-sonnet-5": {"label": "Anthropic — Claude Sonnet 5", "configured": bool(settings.anthropic_api_key)},
}
for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER

_instances: dict[str, LLMProvider] = {}


def list_providers() -> list[dict]:
    return [{"id": pid, **meta} for pid, meta in CATALOG.items()]


def get_llm_provider(provider_id: str) -> LLMProvider:
    if provider_id not in CATALOG:
        raise ProviderUnknown(provider_id)
    if not CATALOG[provider_id]["configured"]:
        raise ProviderNotConfigured(provider_id)

    if provider_id in _instances:
        return _instances[provider_id]

    label = CATALOG[provider_id]["label"]
    if provider_id == "openai-gpt-4o":
        instance: LLMProvider = OpenAILLM(provider_id, label, "gpt-4o", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-gpt-4o-mini":
        instance = OpenAILLM(provider_id, label, "gpt-4o-mini", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "gemini-2.5-flash":
        # "gemini-2.5-flash" itself 404s ("no longer available to new users" per Google's API
        # response) — use the "-latest" alias so this doesn't silently break again on the next
        # model deprecation. Confirmed live: currently resolves to Gemini 3.7 Flash.
        instance = GeminiLLM(provider_id, label, "gemini-flash-latest", settings.gemini_api_key)  # type: ignore[arg-type]
    elif provider_id == "claude-sonnet-5":
        instance = ClaudeLLM(provider_id, label, "claude-sonnet-5", settings.anthropic_api_key)  # type: ignore[arg-type]
    else:
        raise ProviderNotConfigured(provider_id)

    _instances[provider_id] = instance
    return instance
