from collections.abc import AsyncIterator

from anthropic import AsyncAnthropic, Anthropic

from app.providers.llm.base import ChatMessage, LLMProvider


class ClaudeLLM(LLMProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str, base_url: str | None = None):
        """base_url lets this adapter serve any vendor that speaks the Anthropic protocol at a URL of its own (DeepSeek's /anthropic
        endpoint). None keeps the SDK's own default, so real Anthropic calls are unchanged."""
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = Anthropic(api_key=api_key, base_url=base_url)
        self._async_client = AsyncAnthropic(api_key=api_key, base_url=base_url)

    def generate_reply(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> str:
        # `temperature` is rejected ("deprecated for this model") by claude-sonnet-5 — omit it
        # rather than guess at a replacement param; revisit if Anthropic's docs specify one.
        response = self._client.messages.create(
            model=self._model,
            system=system_prompt or None,
            messages=[{"role": m["role"], "content": m["content"]} for m in messages],
            max_tokens=max_tokens,
        )
        return "".join(block.text for block in response.content if block.type == "text")

    async def generate_reply_stream(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> AsyncIterator[str]:
        async with self._async_client.messages.stream(
            model=self._model,
            system=system_prompt or None,
            messages=[{"role": m["role"], "content": m["content"]} for m in messages],
            max_tokens=max_tokens,
        ) as stream:
            async for text in stream.text_stream:
                if text:
                    yield text
