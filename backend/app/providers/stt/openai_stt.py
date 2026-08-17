import io

from openai import OpenAI

from app.providers.stt.base import STTProvider


class OpenAISTT(STTProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = OpenAI(api_key=api_key)

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        ext = "wav" if "wav" in content_type else "mp3" if "mp3" in content_type else "webm"
        file_tuple = (f"audio.{ext}", io.BytesIO(audio_bytes), content_type)
        result = self._client.audio.transcriptions.create(
            model=self._model,
            file=file_tuple,
            language=language or None,
        )
        return result.text
