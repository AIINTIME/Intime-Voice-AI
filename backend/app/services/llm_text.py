"""The text-in, text-out LLM clients (test reply, evaluation, lead scoring, post-call analysis, regression tests, the opening line, the
Prompt tab preview), built from the model a company's agent saved. The model name, endpoint and API key come from the Super Admin's
registry through app/services/llm_resolver.py. Nothing here reads the server's own provider keys, and there is no fallback to them.

A client is built per use: resolving costs one short read, and a key the Super Admin replaced is then picked up on the next call.
"""

from __future__ import annotations

import uuid

from app.providers.llm.base import LLMProvider
from app.providers.llm.claude_llm import ClaudeLLM
from app.providers.llm.gemini_llm import GeminiLLM
from app.providers.llm.openai_llm import OpenAILLM
from app.services.llm_resolver import LLMUnsupportedProvider, ResolvedLLM, deepseek_protocol, resolve_llm_for_tenant

# The vendors that speak the OpenAI chat-completions protocol at a base URL of their own.
OPENAI_COMPATIBLE = frozenset({"openai", "groq", "openrouter"})


def build_text_provider(resolved: ResolvedLLM) -> LLMProvider:
    label = f"{resolved.provider_code}, {resolved.model_code}"
    if resolved.provider_code in OPENAI_COMPATIBLE:
        return OpenAILLM(resolved.model_id, label, resolved.model_code, resolved.api_key, base_url=resolved.base_url)
    if resolved.provider_code == "deepseek":
        # DeepSeek serves two protocols at two URLs; the stored URL says which (see llm_resolver.deepseek_protocol).
        if not resolved.base_url:
            raise LLMUnsupportedProvider("No endpoint URL is stored for this DeepSeek model.", resolved.model_id)
        if deepseek_protocol(resolved.base_url) == "anthropic":
            return ClaudeLLM(resolved.model_id, label, resolved.model_code, resolved.api_key, base_url=resolved.base_url)
        return OpenAILLM(resolved.model_id, label, resolved.model_code, resolved.api_key, base_url=resolved.base_url)
    if resolved.provider_code == "anthropic":
        return ClaudeLLM(resolved.model_id, label, resolved.model_code, resolved.api_key)
    if resolved.provider_code == "google":
        return GeminiLLM(resolved.model_id, label, resolved.model_code, resolved.api_key)
    raise LLMUnsupportedProvider(f"The LLM provider '{resolved.provider_code}' is not supported by this application yet.", resolved.model_id)


def get_llm_provider(tenant_id: uuid.UUID, model_id: str | None) -> LLMProvider:
    """The client for `model_id` as saved on an agent of `tenant_id`. Raises an LLMResolveError subclass (a ProviderNotConfigured) when the
    model is not selected, not allocated to the company, has no readable key, or is from a vendor this application cannot call yet."""
    return build_text_provider(resolve_llm_for_tenant(tenant_id, model_id))
