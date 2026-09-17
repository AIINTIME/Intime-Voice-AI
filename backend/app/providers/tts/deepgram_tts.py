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

# Deepgram has no dynamic "list voices" API (confirmed — their docs page for TTS models lists
# these as static content, no endpoint mentioned) — each Aura voice is itself a distinct model
# id, e.g. "aura-2-thalia-en". Verified against developers.deepgram.com/docs/tts-models; English
# only here (Aura also has Spanish, Dutch, French, German, Italian, Japanese voices, omitted to
# keep this list a manageable size — extend if a non-English default is needed).
_ENGLISH_VOICE_NAMES = [
    "thalia", "andromeda", "helena", "apollo", "arcas", "aries", "amalthea", "asteria", "athena",
    "atlas", "aurora", "callista", "cora", "cordelia", "delia", "draco", "electra", "harmonia",
    "hera", "hermes", "hyperion", "iris", "janus", "juno", "jupiter", "luna", "mars", "minerva",
    "neptune", "odysseus", "ophelia", "orion", "orpheus", "pandora", "phoebe", "pluto", "saturn",
    "selene", "theia", "vesta", "zeus",
]
_VOICES = [{"id": f"aura-2-{name}-en", "name": name.capitalize(), "language": "en"} for name in _ENGLISH_VOICE_NAMES]


class DeepgramTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake per call.
        self._client = httpx.Client(
            headers={"Authorization": f"Token {api_key}", "Content-Type": "application/json"}, timeout=30.0
        )

    def list_voices(self) -> list[dict]:
        return _VOICES

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        params: dict = {"model": voice or self._model}
        if output_format == "pcm":
            params["encoding"] = "linear16"
            params["sample_rate"] = settings.tts_output_sample_rate
        response = self._client.post(DEEPGRAM_SPEAK_URL, params=params, json={"text": text})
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
