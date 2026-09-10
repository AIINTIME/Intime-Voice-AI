import asyncio
import json
from collections.abc import AsyncIterator

import httpx
import websockets

from app.config import settings
from app.providers.tts.base import TTSProvider

# Verified against Deepgram's current API reference (developers.deepgram.com/docs/tts-rest,
# .../reference/text-to-speech-api/speak-streaming).
DEEPGRAM_SPEAK_URL = "https://api.deepgram.com/v1/speak"
DEEPGRAM_SPEAK_STREAM_URL = "wss://api.deepgram.com/v1/speak"
RECEIVE_IDLE_TIMEOUT_S = 5.0


class DeepgramTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        params: dict = {"model": voice or self._model}
        if output_format == "pcm":
            params["encoding"] = "linear16"
            params["sample_rate"] = settings.tts_output_sample_rate
        response = httpx.post(
            DEEPGRAM_SPEAK_URL,
            params=params,
            headers={"Authorization": f"Token {self._api_key}", "Content-Type": "application/json"},
            json={"text": text},
            timeout=30.0,
        )
        response.raise_for_status()
        content_type = "audio/x-l16" if output_format == "pcm" else response.headers.get("Content-Type", "audio/mpeg")
        return response.content, content_type

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        params = f"model={voice or self._model}"
        if output_format == "pcm":
            params += f"&encoding=linear16&sample_rate={settings.tts_output_sample_rate}"
        url = f"{DEEPGRAM_SPEAK_STREAM_URL}?{params}"
        headers = {"Authorization": f"Token {self._api_key}"}
        async with websockets.connect(url, additional_headers=headers) as ws:
            await ws.send(json.dumps({"type": "Speak", "text": text}))
            await ws.send(json.dumps({"type": "Flush"}))
            while True:
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                except (asyncio.TimeoutError, websockets.exceptions.ConnectionClosed):
                    break
                if isinstance(raw, bytes):
                    if raw:
                        yield raw
                    continue
                msg = json.loads(raw)
                if msg.get("type") == "Flushed":
                    break
            try:
                await ws.send(json.dumps({"type": "Close"}))
            except Exception:
                pass
