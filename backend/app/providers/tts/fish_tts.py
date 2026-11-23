"""Fish Audio preview/batch adapter (PRD §3.49). Live calls use the LiveKit plugin
(`livekit-plugins-fishaudio`, WebSocket `wss://api.fish.audio/v1/tts/live`); this adapter backs the
Agent Studio voice-preview button and the listening-test script through the documented REST endpoint.

Verified against docs.fish.audio (read 2026-11-06): `POST https://api.fish.audio/v1/tts` with
`Authorization: Bearer <FISH_API_KEY>`, the model in a `model` header, a JSON body carrying `text`,
`reference_id` (the voice id) and `format`; voices are listed by `GET https://api.fish.audio/model`
(items keyed by `_id`). A voice is a Fish "voice model" id (fish.audio/m/<id>); the docs name no stock
Indian-language voices, so pick or clone one on fish.audio. NOT exercised against the live API here.
"""

import httpx

from app.config import settings
from app.providers.tts import models
from app.providers.tts.base import TTSProvider

FISH_TTS_URL = "https://api.fish.audio/v1/tts"
FISH_MODELS_URL = "https://api.fish.audio/model"


class FishTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, model_id: str = models.FISH_MODEL):
        self.id = provider_id
        self.label = label
        self._model_id = model_id
        # Persistent client: no fresh TCP+TLS handshake on every preview (same reason as the other adapters).
        self._client = httpx.Client(headers={"Authorization": f"Bearer {api_key}"}, timeout=30.0)

    def list_voices(self) -> list[dict]:
        """The most-used public voice models. Response shape per the docs: items keyed by `_id`; the
        `languages` field is read defensively because the docs do not spell it out."""
        response = self._client.get(FISH_MODELS_URL, params={"page_size": 100, "sort_by": "score"}, timeout=15.0)
        response.raise_for_status()
        voices = []
        for item in response.json().get("items", []):
            vid = item.get("_id")
            if not vid:
                continue
            languages = item.get("languages") or []
            voices.append({"id": vid, "name": item.get("title") or vid, "language": languages[0] if languages else None})
        return voices

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        body: dict = {"text": text, "format": "pcm" if output_format == "pcm" else "mp3", "latency": "balanced"}
        if voice:
            body["reference_id"] = voice
        if output_format == "pcm":
            body["sample_rate"] = settings.tts_output_sample_rate
        response = self._client.post(FISH_TTS_URL, json=body, headers={"model": self._model_id})
        response.raise_for_status()
        return response.content, "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
