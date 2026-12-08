"""The text-in, text-out LLM clients built from a resolved model (app/services/llm_text.py), and the proof that nothing in the LLM path
reads the server's own provider keys any more."""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402

from app.config import settings  # noqa: E402
from app.providers.errors import ProviderNotConfigured  # noqa: E402
from app.providers.llm.claude_llm import ClaudeLLM  # noqa: E402
from app.providers.llm.gemini_llm import GeminiLLM  # noqa: E402
from app.providers.llm.openai_llm import OpenAILLM  # noqa: E402
from app.services import llm_resolver, llm_text  # noqa: E402
from llm_helpers import DEEPSEEK_ANTHROPIC_URL, DEEPSEEK_URL, GROQ_URL, R  # noqa: E402


@pytest.mark.parametrize(
    "name,client,url",
    [
        ("openai-gpt-4o", OpenAILLM, "https://api.openai.com/v1"),
        ("groq-gpt-oss-120b", OpenAILLM, GROQ_URL),
        ("openrouter", OpenAILLM, "https://openrouter.ai/api/v1"),
        ("claude-sonnet-5", ClaudeLLM, None),
        ("gemini-2.5-flash", GeminiLLM, None),
    ],
)
def test_each_vendor_gets_its_own_client(name, client, url):
    resolved = R(name, key="k-test")
    provider = llm_text.build_text_provider(resolved)
    assert isinstance(provider, client)
    assert provider.id == resolved.model_id
    if client is OpenAILLM:
        assert provider._model == resolved.model_code
        assert str(provider._client.base_url).rstrip("/") == url.rstrip("/")
        assert provider._client.api_key == "k-test"


def test_deepseek_on_its_openai_endpoint_gets_the_openai_client():
    provider = llm_text.build_text_provider(R("deepseek-chat", key="k-ds"))
    assert isinstance(provider, OpenAILLM) and provider._model == "deepseek-chat"
    assert str(provider._client.base_url).rstrip("/") == DEEPSEEK_URL
    assert provider._client.api_key == "k-ds"


def test_deepseek_on_its_anthropic_endpoint_gets_the_claude_client_at_that_url():
    provider = llm_text.build_text_provider(R("deepseek-chat-anthropic", key="k-ds"))
    assert isinstance(provider, ClaudeLLM) and provider._model == "deepseek-chat"
    assert str(provider._client.base_url).rstrip("/") == DEEPSEEK_ANTHROPIC_URL
    assert provider._client.api_key == "k-ds"


def test_deepseek_without_a_stored_url_is_refused():
    with pytest.raises(llm_resolver.LLMUnsupportedProvider):
        llm_text.build_text_provider(R("deepseek-no-url"))


@pytest.mark.parametrize(
    "url,protocol",
    [
        (DEEPSEEK_URL, "openai"),
        (DEEPSEEK_URL + "/", "openai"),
        (DEEPSEEK_ANTHROPIC_URL, "anthropic"),
        (DEEPSEEK_ANTHROPIC_URL + "/", "anthropic"),
        ("https://API.DeepSeek.com/Anthropic", "anthropic"),
        (None, "openai"),
    ],
)
def test_the_stored_url_picks_the_deepseek_protocol(url, protocol):
    assert llm_resolver.deepseek_protocol(url) == protocol


def test_a_claude_client_with_no_url_keeps_the_anthropic_default():
    provider = llm_text.build_text_provider(R("claude-sonnet-5"))
    assert "anthropic.com" in str(provider._client.base_url)


def test_a_vendor_the_application_cannot_call_yet_is_refused():
    odd = llm_resolver.ResolvedLLM("id", "mistral", "large", None, "k")
    with pytest.raises(llm_resolver.LLMUnsupportedProvider):
        llm_text.build_text_provider(odd)


def test_get_llm_provider_resolves_for_the_tenant_then_builds(monkeypatch):
    tenant = uuid.uuid4()
    seen = []

    def fake_resolve(tenant_id, model_id):
        seen.append((tenant_id, model_id))
        return R("openai-gpt-4o-mini", key="k-1")

    monkeypatch.setattr(llm_text, "resolve_llm_for_tenant", fake_resolve)
    provider = llm_text.get_llm_provider(tenant, "the-saved-model-id")
    assert seen == [(tenant, "the-saved-model-id")]
    assert isinstance(provider, OpenAILLM) and provider._model == "gpt-4o-mini"


def test_with_no_stored_key_the_server_own_key_is_never_used(monkeypatch):
    """The point of this work: no fallback to the .env keys. The server has its own OpenAI key here, and the call still fails."""
    monkeypatch.setattr(settings, "openai_api_key", "server-own-key-must-not-be-used")

    def no_key(tenant_id, model_id):
        raise llm_resolver.LLMNoKey("No API key is set for the LLM provider 'openai'.")

    monkeypatch.setattr(llm_text, "resolve_llm_for_tenant", no_key)
    with pytest.raises(ProviderNotConfigured):
        llm_text.get_llm_provider(uuid.uuid4(), "x")


def test_the_old_registry_no_longer_builds_clients():
    from app.providers.llm import registry

    assert not hasattr(registry, "get_llm_provider")
    assert not hasattr(registry, "_instances")


def test_no_llm_code_reads_the_servers_own_provider_keys():
    """A guard against it coming back: the LLM modules never mention the .env key settings."""
    import inspect

    from app.livekit import provider_mapping
    from app.services import llm_resolver as resolver

    leaf_sources = "".join(inspect.getsource(f) for f in (provider_mapping._build_llm_leaf, provider_mapping._build_light_leaf, provider_mapping.build_llm))
    for module_source in (inspect.getsource(llm_text), inspect.getsource(resolver), leaf_sources):
        for setting_name in ("openai_api_key", "anthropic_api_key", "gemini_api_key", "groq_api_key", "openrouter_api_key"):
            assert setting_name not in module_source, setting_name
