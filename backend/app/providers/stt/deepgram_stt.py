import asyncio
import json
from collections.abc import AsyncIterator

import httpx
import websockets

from app.providers.stt.base import STTProvider

# Verified against Deepgram's current API reference (developers.deepgram.com/reference/
# speech-to-text/listen-pre-recorded and listen-streaming).
DEEPGRAM_LISTEN_URL = "https://api.deepgram.com/v1/listen"
DEEPGRAM_STREAM_URL = "wss://api.deepgram.com/v1/listen"


class DeepgramSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake per call.
        self._client = httpx.Client(headers={"Authorization": f"Token {api_key}"}, timeout=30.0)

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        params = {"model": self._model, "punctuate": "true"}
        if language:
            params["language"] = language
        response = self._client.post(
            DEEPGRAM_LISTEN_URL,
            params=params,
            headers={"Content-Type": content_type},
            content=audio_bytes,
        )
        response.raise_for_status()
        results = response.json().get("results", {})
        channels = results.get("channels", [])
        if not channels:
            return ""
        alternatives = channels[0].get("alternatives", [])
        return alternatives[0]["transcript"] if alternatives else ""

    async def transcribe_stream(
        self,
        audio_chunks: AsyncIterator[bytes],
        content_type: str,
        language: str | None = None,
        sample_rate_hertz: int = 16000,
    ) -> AsyncIterator[tuple[str, bool]]:
        params = f"model={self._model}&encoding=linear16&sample_rate={sample_rate_hertz}"
        if language:
            params += f"&language={language}"
        url = f"{DEEPGRAM_STREAM_URL}?{params}"
        headers = {"Authorization": f"Token {self._api_key}"}
        async with websockets.connect(url, additional_headers=headers) as ws:
            import asyncio

            async def _send_audio() -> None:
                async for chunk in audio_chunks:
                    await ws.send(chunk)
                # Deepgram's documented convention for signalling end-of-audio on a live
                # connection — triggers any remaining buffered results, then the server closes.
                await ws.send(json.dumps({"type": "CloseStream"}))

            sender_task = asyncio.create_task(_send_audio())
            try:
                async for raw in ws:
                    msg = json.loads(raw)
                    if msg.get("type") != "Results":
                        continue
                    alternatives = msg.get("channel", {}).get("alternatives", [])
                    if not alternatives:
                        continue
                    text = alternatives[0].get("transcript", "")
                    if text:
                        yield text, bool(msg.get("is_final", False))
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                if not sender_task.done():
                    sender_task.cancel()
