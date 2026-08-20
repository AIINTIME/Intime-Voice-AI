import asyncio
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import TypedDict


class ChatMessage(TypedDict):
    role: str  # "user" | "assistant"
    content: str


class LLMProvider(ABC):
    id: str
    label: str

    @abstractmethod
    def generate_reply(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> str:
        """Return the assistant's next reply given conversation history so far. Used by the
        standalone playground endpoint (/api/llm/generate) and as the default implementation
        backing generate_reply_stream below — never removed or forked, per-provider streaming
        overrides sit alongside it, not instead of it."""
        ...

    async def generate_reply_stream(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> AsyncIterator[str]:
        """Yields the reply incrementally as text deltas, for overlapping TTS synthesis with
        LLM generation instead of waiting for the full completion. Default implementation for
        a provider with no native async streaming support: runs the existing blocking
        generate_reply() in a thread and yields the whole result as one chunk — correct
        behavior either way, just without the latency benefit of true token-by-token streaming.
        Override this in a subclass to get real streaming."""
        text = await asyncio.to_thread(self.generate_reply, system_prompt, messages, temperature, max_tokens)
        if text:
            yield text
