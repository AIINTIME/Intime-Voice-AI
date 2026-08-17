from openai import OpenAI

from app.providers.tts.base import TTSProvider


class OpenAITTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = OpenAI(api_key=api_key)

    def synthesize(self, text: str, voice: str | None = None) -> tuple[bytes, str]:
        response = self._client.audio.speech.create(
            model=self._model,
            voice=voice or "alloy",
            input=text,
        )
        return response.content, "audio/mpeg"
