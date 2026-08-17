from openai import OpenAI

from app.providers.llm.base import ChatMessage, LLMProvider


class OpenAILLM(LLMProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = OpenAI(api_key=api_key)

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
