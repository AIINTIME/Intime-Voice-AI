import base64
import json
from collections.abc import AsyncIterator

import httpx

from app.config import settings
from app.providers.tts import models
from app.providers.tts.base import TTSProvider

# Verified against Inworld's own inworld-ai/inworld-api-examples repo
# (tts/python/example_tts.py, example_tts_stream.py) — same verify-before-trust approach used
# for inworld_stt.py. Reuses INWORLD_API_KEY (app/config.py) — already the final base64
# `<api-key>:<api-secret>` value expected directly after "Basic ".
INWORLD_TTS_URL = "https://api.inworld.ai/tts/v1/voice"
INWORLD_TTS_STREAM_URL = "https://api.inworld.ai/tts/v1/voice:stream"
INWORLD_VOICES_URL = "https://api.inworld.ai/tts/v1/voices"
DEFAULT_VOICE_ID = "Ashley"
DEFAULT_MODEL_ID = models.INWORLD_MODEL


class InworldTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, model_id: str = DEFAULT_MODEL_ID):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._model_id = model_id
        headers = {"Authorization": f"Basic {api_key}", "Content-Type": "application/json"}
        # Persistent clients for both the batch endpoint and the HTTP-streaming (NDJSON, not a
        # websocket) endpoint — plain HTTP connections can be safely reused across calls, unlike
        # the raw-websocket streaming used by inworld_stt.py's transcribe_stream().
        self._client = httpx.Client(headers=headers, timeout=30.0)
        self._async_client = httpx.AsyncClient(headers=headers, timeout=30.0)

    def _body(self, text: str, voice: str | None, output_format: str | None) -> dict:
        if output_format == "pcm":
            audio_config = {"audio_encoding": "LINEAR16", "sample_rate_hertz": settings.tts_output_sample_rate}
        else:
            audio_config = {"audio_encoding": "MP3", "sample_rate_hertz": 24000, "bit_rate": 32000}
        return {
            "text": text,
            "voice_id": voice or DEFAULT_VOICE_ID,
            "model_id": self._model_id,
            "audio_config": audio_config,
        }

    def list_voices(self) -> list[dict]:
        response = self._client.get(INWORLD_VOICES_URL, timeout=15.0)
        response.raise_for_status()
        voices = []
        for v in response.json().get("voices", []):
            tags = v.get("tags", [])
            gender = next((t for t in tags if t in ("male", "female")), None)
            languages = v.get("languages", [])
            voices.append(
                {
                    "id": v["voiceId"],
                    "name": v.get("displayName", v["voiceId"]),
                    "language": languages[0] if languages else None,
                    "gender": gender,
                }
            )
        return voices

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        response = self._client.post(INWORLD_TTS_URL, json=self._body(text, voice, output_format))
        response.raise_for_status()
        audio_bytes = base64.b64decode(response.json()["audioContent"])
        content_type = "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
        return audio_bytes, content_type

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        async with self._async_client.stream(
            "POST", INWORLD_TTS_STREAM_URL, json=self._body(text, voice, output_format)
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                chunk = json.loads(line)
                result = chunk.get("result")
                if result and "audioContent" in result:
                    yield base64.b64decode(result["audioContent"])
