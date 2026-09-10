from collections.abc import AsyncIterator

from openai import AsyncOpenAI, OpenAI

from app.providers.llm.base import ChatMessage, LLMProvider


class OpenAILLM(LLMProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str, base_url: str | None = None):
        """base_url lets this same adapter serve any OpenAI-chat-completions-compatible
        vendor (Groq, OpenRouter) — both are documented as drop-in compatible with the OpenAI
        client libraries via just a different base_url + API key, no protocol differences."""
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = OpenAI(api_key=api_key, base_url=base_url)
        self._async_client = AsyncOpenAI(api_key=api_key, base_url=base_url)

    def generate_reply(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> str:
        response = self._client.chat.completions.create(
            model=self._model,
            temperature=temperature,
            max_tokens=max_tokens,
            messages=[{"role": "system", "content": system_prompt}, *messages],  # type: ignore[list-item]
        )
        return response.choices[0].message.content or ""

    async def generate_reply_stream(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> AsyncIterator[str]:
        stream = await self._async_client.chat.completions.create(
            model=self._model,
            temperature=temperature,
            max_tokens=max_tokens,
            messages=[{"role": "system", "content": system_prompt}, *messages],  # type: ignore[list-item]
            stream=True,
        )
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta
