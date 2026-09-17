import json
from collections.abc import AsyncIterator

import httpx

from app.providers.llm.base import ChatMessage, LLMProvider

GEMINI_URL_TEMPLATE = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
GEMINI_STREAM_URL_TEMPLATE = "https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent"


class GeminiLLM(LLMProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent clients — avoids a fresh TCP+TLS handshake per call. Safe to reuse across
        # calls even for the streaming (SSE-over-HTTP) method below, unlike a raw websocket
        # session tied to one exchange.
        self._client = httpx.Client(timeout=30.0)
        self._async_client = httpx.AsyncClient(timeout=30.0)

    def generate_reply(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> str:
        contents = [
            {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
            for m in messages
        ]
        body = {
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
        }
        if system_prompt:
            body["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        response = self._client.post(
            GEMINI_URL_TEMPLATE.format(model=self._model), params={"key": self._api_key}, json=body
        )
        response.raise_for_status()
        data = response.json()
        return data["candidates"][0]["content"]["parts"][0]["text"]

    async def generate_reply_stream(
        self,
        system_prompt: str,
        messages: list[ChatMessage],
        temperature: float = 0.3,
        max_tokens: int = 512,
    ) -> AsyncIterator[str]:
        contents = [
            {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
            for m in messages
        ]
        body = {
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
        }
        if system_prompt:
            body["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        async with self._async_client.stream(
            "POST",
            GEMINI_STREAM_URL_TEMPLATE.format(model=self._model),
            params={"key": self._api_key, "alt": "sse"},
            json=body,
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[len("data:") :].strip()
                if not payload:
                    continue
                try:
                    data = json.loads(payload)
                    text = data["candidates"][0]["content"]["parts"][0]["text"]
                except (KeyError, IndexError, json.JSONDecodeError):
                    continue
                if text:
                    yield text
