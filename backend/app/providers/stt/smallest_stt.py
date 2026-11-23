import asyncio
import json
from collections.abc import AsyncIterator

import httpx
import websockets

from app.providers.stt.base import STTProvider

# Verified against Smallest AI's Pulse STT quickstarts (docs.smallest.ai/models/documentation/
# speech-to-text-pulse/{pre-recorded,realtime-web-socket}/quickstart).
SMALLEST_BATCH_URL = "https://api.smallest.ai/waves/v1/stt/"
SMALLEST_STREAM_URL = "wss://api.smallest.ai/waves/v1/stt/live"

# Smallest AI's streaming docs don't document an explicit end-of-audio/close message — only
# that the server sends is_last=true on its own final message. Mirrors Inworld's approach: stop
# waiting once nothing arrives for this long after our last chunk was sent, then close ourselves.
RECEIVE_IDLE_TIMEOUT_S = 2.0


class SmallestSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake per call.
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/octet-stream"}, timeout=60.0
        )

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        response = self._client.post(
            SMALLEST_BATCH_URL, params={"model": self._model, "language": language or "en"}, content=audio_bytes
        )
        response.raise_for_status()
        return response.json().get("transcription", "")

    async def transcribe_stream(
        self,
        audio_chunks: AsyncIterator[bytes],
        content_type: str,
        language: str | None = None,
        sample_rate_hertz: int = 16000,
    ) -> AsyncIterator[tuple[str, bool]]:
        url = (
            f"{SMALLEST_STREAM_URL}?model={self._model}&language={language or 'en'}"
            f"&encoding=linear16&sample_rate={sample_rate_hertz}"
        )
        headers = {"Authorization": f"Bearer {self._api_key}"}
        async with websockets.connect(url, additional_headers=headers) as ws:

            async def _send_audio() -> None:
                async for chunk in audio_chunks:
                    await ws.send(chunk)

            sender_task = asyncio.create_task(_send_audio())
            try:
                while True:
                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                    except asyncio.TimeoutError:
                        if sender_task.done():
                            break
                        continue
                    msg = json.loads(raw)
                    text = msg.get("transcript", "")
                    if text:
                        yield text, bool(msg.get("is_final", False))
                    if msg.get("is_last"):
                        break
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                if not sender_task.done():
                    sender_task.cancel()
