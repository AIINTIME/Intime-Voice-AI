"""Test Agent chat preview (app/routers/agents.py) — deliberately independent of
app/services/conversation_turn.py (the live-call pipeline), so this plain HTTP
request/response feature never pulls in FastAPI-websocket/STT/TTS/Vobiz-vendor
dependencies it doesn't need. Shares only the prompt-building/KB-retrieval helpers in
app/services/prompt_context.py, which both this module and conversation_turn.py depend on.
"""

import logging

from app.models.agent import Agent
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.registry import get_llm_provider
from app.services.prompt_context import FALLBACK_REPLY, apply_known_context_vars, retrieve_kb_context_for_agent

logger = logging.getLogger("test_reply")


def generate_test_reply(agent: Agent, user_message: str, history: list[dict]) -> tuple[str, str | None]:
    """Non-streaming single reply generation for the Test Agent chat (app/routers/agents.py) —
    a plain HTTP request/response, not a live call, so there's no latency reason to stream here.
    Builds the exact same system prompt (guardrails + Knowledge Base grounding) as the real
    call loop, just via each provider's synchronous generate_reply(). Returns (reply,
    provider_id_used) — (FALLBACK_REPLY, None) if every configured provider failed."""
    kb_context, _kb_chunk_count = retrieve_kb_context_for_agent(agent.id, user_message)
    system_prompt = agent.system_prompt or ""
    if agent.guardrails:
        system_prompt = f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    if kb_context:
        system_prompt = f"{system_prompt}\n\n{kb_context}"
    system_prompt = apply_known_context_vars(system_prompt, None, None)

    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(provider_id)
            reply = provider.generate_reply(
                system_prompt=system_prompt,
                messages=history,
                temperature=agent.temperature or 0.3,
                max_tokens=agent.max_tokens or 512,
            )
            if reply and reply.strip():
                return reply.strip(), provider_id
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("LLM provider %s not usable for test chat, trying next", provider_id)
        except Exception:
            logger.exception("LLM provider %s failed for test chat", provider_id)

    return FALLBACK_REPLY, None
