import asyncio
import base64
import json
import uuid
from collections.abc import AsyncIterator

import httpx
import websockets

from app.config import settings
from app.providers.tts.base import TTSProvider

# Verified against Soniox's current API reference (soniox.com/docs/tts/rest-api/generate-speech
# for batch; soniox.com/docs/api-reference/tts/websocket-api for streaming).
SONIOX_TTS_REST_URL = "https://tts-rt.soniox.com/tts"
SONIOX_TTS_MODELS_URL = "https://api.soniox.com/v1/tts-models"
SONIOX_TTS_STREAM_URL = "wss://tts-rt.soniox.com/tts-websocket"
DEFAULT_VOICE = "Adrian"
RECEIVE_IDLE_TIMEOUT_S = 5.0


class SonioxTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client for the REST endpoints — avoids a fresh TCP+TLS handshake per call.
        # synthesize_stream()'s raw websocket below stays per-call: tied to one utterance.
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}, timeout=30.0
        )

    def list_voices(self) -> list[dict]:
        response = self._client.get(SONIOX_TTS_MODELS_URL, timeout=15.0)
        response.raise_for_status()
        voices = []
        for model in response.json().get("models", []):
            for v in model.get("voices", []):
                voices.append({"id": v["id"], "name": v["id"], "gender": v.get("gender")})
        return voices

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        body = {
            "text": text,
            "model": self._model,
            "language": "en",
            "voice": voice or DEFAULT_VOICE,
            "audio_format": "pcm_s16le" if output_format == "pcm" else "mp3",
        }
        if output_format == "pcm":
            body["sample_rate"] = settings.tts_output_sample_rate
        response = self._client.post(SONIOX_TTS_REST_URL, json=body)
        response.raise_for_status()
        content_type = "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
        return response.content, content_type

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        async with websockets.connect(SONIOX_TTS_STREAM_URL) as ws:
            stream_id = str(uuid.uuid4())
            await ws.send(
                json.dumps(
                    {
                        "api_key": self._api_key,
                        "model": self._model,
                        "language": "en",
                        "voice": voice or DEFAULT_VOICE,
                        "audio_format": "pcm_s16le" if output_format == "pcm" else "mp3",
                        "sample_rate": settings.tts_output_sample_rate if output_format == "pcm" else 24000,
                        "stream_id": stream_id,
                    }
                )
            )
            await ws.send(json.dumps({"text": text, "text_end": True, "stream_id": stream_id}))
            while True:
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                except (asyncio.TimeoutError, websockets.exceptions.ConnectionClosed):
                    break
                msg = json.loads(raw)
                if msg.get("audio"):
                    yield base64.b64decode(msg["audio"])
                if msg.get("audio_end") or msg.get("terminated"):
                    break
