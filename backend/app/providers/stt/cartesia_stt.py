import asyncio
import json
from collections.abc import AsyncIterator

import httpx
import websockets

from app.providers.stt.base import STTProvider

# Verified against Cartesia's current API reference (docs.cartesia.ai/api-reference/stt/
# transcribe for batch; docs.cartesia.ai/api-reference/stt/stt + docs.pipecat.ai's Cartesia STT
# service for the websocket protocol).
CARTESIA_BATCH_URL = "https://api.cartesia.ai/stt"
CARTESIA_STREAM_URL = "wss://api.cartesia.ai/stt/websocket"
CARTESIA_VERSION = "2026-08-14"

# Confirmed empirically (a live test hung indefinitely on `async for raw in ws`): Cartesia
# doesn't proactively close the socket once done producing results for audio it's already
# received. Same idle-timeout-based shutdown as the Inworld/Smallest AI adapters.
RECEIVE_IDLE_TIMEOUT_S = 2.0


class CartesiaSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake on every
        # call. Not applied to transcribe_stream()'s raw websocket below: each streaming call is
        # inherently tied to one utterance's audio and naturally opens/closes with it, unlike a
        # reusable HTTP connection pool.
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {api_key}", "Cartesia-Version": CARTESIA_VERSION}, timeout=30.0
        )

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        ext = "wav" if "wav" in content_type else "mp3" if "mp3" in content_type else "flac"
        files = {"file": (f"audio.{ext}", audio_bytes, content_type)}
        data = {"model": self._model, "language": language or "en"}
        response = self._client.post(CARTESIA_BATCH_URL, files=files, data=data)
        response.raise_for_status()
        return response.json().get("text", "")

    async def transcribe_stream(
        self,
        audio_chunks: AsyncIterator[bytes],
        content_type: str,
        language: str | None = None,
        sample_rate_hertz: int = 16000,
    ) -> AsyncIterator[tuple[str, bool]]:
        url = (
            f"{CARTESIA_STREAM_URL}?model={self._model}&encoding=pcm_s16le&sample_rate={sample_rate_hertz}"
            f"&cartesia_version={CARTESIA_VERSION}&access_token={self._api_key}"
        )
        async with websockets.connect(url) as ws:

            async def _send_audio() -> None:
                async for chunk in audio_chunks:
                    await ws.send(chunk)
                await ws.send("finalize")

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
                    if msg.get("type") != "transcript":
                        continue
                    text = msg.get("text", "")
                    if text:
                        yield text, bool(msg.get("is_final", False))
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                if not sender_task.done():
                    sender_task.cancel()
