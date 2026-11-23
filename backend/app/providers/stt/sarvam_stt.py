import httpx

from app.providers.stt.base import STTProvider

# NOTE: implemented from general knowledge of Sarvam's REST API shape (endpoint, header name,
# multipart field names, model id). Verify against Sarvam's current API docs
# (https://docs.sarvam.ai) before relying on this in a demo — exact field/param names may have
# changed. This is the one adapter in this file that hasn't been confirmed against live docs.
SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"


class SarvamSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client — avoids a fresh TCP+TLS handshake per call.
        self._client = httpx.Client(headers={"api-subscription-key": api_key}, timeout=30.0)

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        ext = "wav" if "wav" in content_type else "mp3" if "mp3" in content_type else "webm"
        files = {"file": (f"audio.{ext}", audio_bytes, content_type)}
        data = {"model": self._model}
        if language:
            data["language_code"] = language

        response = self._client.post(SARVAM_STT_URL, files=files, data=data)
        response.raise_for_status()
        return response.json()["transcript"]
