import asyncio
import base64
import json
import uuid
from collections.abc import AsyncIterator

import httpx
import websockets

from app.config import settings
from app.providers.tts.base import TTSProvider

# Verified against Cartesia's current API reference (docs.cartesia.ai/get-started/
# make-an-api-request, docs.cartesia.ai/api-reference/tts/bytes, docs.cartesia.ai/api-reference/
# tts/tts for the websocket protocol).
CARTESIA_BYTES_URL = "https://api.cartesia.ai/tts/bytes"
CARTESIA_VOICES_URL = "https://api.cartesia.ai/voices"
CARTESIA_STREAM_URL = "wss://api.cartesia.ai/tts/websocket"
CARTESIA_VERSION = "2026-08-14"
RECEIVE_IDLE_TIMEOUT_S = 5.0
# A real, documented default voice — Cartesia rejects any non-UUID voice id outright ("voice ID
# must be a valid UUID"), confirmed via a live 400 response during testing.
DEFAULT_VOICE_ID = "f786b574-daa5-4673-aa0c-cbe3e8534c02"


def _output_format(output_format: str | None) -> dict:
    if output_format == "pcm":
        return {"container": "raw", "encoding": "pcm_s16le", "sample_rate": settings.tts_output_sample_rate}
    return {"container": "mp3", "sample_rate": 44100, "bit_rate": 128000}


class CartesiaTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model_id: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model_id = model_id
        self._api_key = api_key
        # Persistent client for the REST endpoints (bytes/voices) — avoids a fresh TCP+TLS
        # handshake on every call. synthesize_stream()'s raw websocket below is left per-call:
        # each streaming call is tied to one utterance and naturally opens/closes with it.
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {api_key}", "Cartesia-Version": CARTESIA_VERSION}, timeout=30.0
        )

    def list_voices(self) -> list[dict]:
        voices: list[dict] = []
        cursor: str | None = None
        # Paginated — cap at a few pages so a very large voice library can't turn this into an
        # unbounded number of round-trips on a UI request.
        for _ in range(5):
            params = {"starting_after": cursor} if cursor else {}
            response = self._client.get(CARTESIA_VOICES_URL, params=params, timeout=15.0)
            response.raise_for_status()
            body = response.json()
            for v in body.get("data", []):
                voices.append({"id": v["id"], "name": v.get("name", v["id"]), "language": v.get("language")})
            if not body.get("has_more") or not body.get("data"):
                break
            cursor = body["data"][-1]["id"]
        return voices

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        response = self._client.post(
            CARTESIA_BYTES_URL,
            json={
                "model_id": self._model_id,
                "transcript": text,
                "voice": {"mode": "id", "id": voice or DEFAULT_VOICE_ID},
                "output_format": _output_format(output_format),
            },
            timeout=30.0,
        )
        response.raise_for_status()
        content_type = "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
        return response.content, content_type

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        url = f"{CARTESIA_STREAM_URL}?cartesia_version={CARTESIA_VERSION}&access_token={self._api_key}"
        async with websockets.connect(url) as ws:
            context_id = str(uuid.uuid4())
            await ws.send(
                json.dumps(
                    {
                        "context_id": context_id,
                        "model_id": self._model_id,
                        "transcript": text,
                        "voice": {"mode": "id", "id": voice or DEFAULT_VOICE_ID},
                        "output_format": _output_format(output_format),
                    }
                )
            )
            while True:
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                except (asyncio.TimeoutError, websockets.exceptions.ConnectionClosed):
                    break
                msg = json.loads(raw)
                if msg.get("type") == "chunk" and msg.get("data"):
                    yield base64.b64decode(msg["data"])
                if msg.get("done") or msg.get("type") == "done":
                    break
