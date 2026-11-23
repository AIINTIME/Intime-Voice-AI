import asyncio
import base64
import json
from collections.abc import AsyncIterator

import httpx
import websockets

from app.providers.stt.base import STTProvider

# Verified against ElevenLabs' current API reference (elevenlabs.io/docs/api-reference/
# speech-to-text/convert for batch; .../v-1-speech-to-text-realtime for streaming). Uses the
# same ELEVENLABS_API_KEY already configured for TTS — one ElevenLabs account covers both.
ELEVENLABS_BATCH_URL = "https://api.elevenlabs.io/v1/speech-to-text"
ELEVENLABS_STREAM_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime"


class ElevenLabsSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake per call.
        # transcribe_stream()'s raw websocket below stays per-call: tied to one utterance.
        self._client = httpx.Client(headers={"xi-api-key": api_key}, timeout=30.0)

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        ext = "wav" if "wav" in content_type else "mp3" if "mp3" in content_type else "webm"
        files = {"file": (f"audio.{ext}", audio_bytes, content_type)}
        # Batch transcription only supports scribe_v1/scribe_v1_experimental — scribe_v2_realtime
        # is the streaming-only model, per ElevenLabs' own docs.
        data = {"model_id": "scribe_v1"}
        if language:
            data["language_code"] = language
        response = self._client.post(ELEVENLABS_BATCH_URL, files=files, data=data)
        response.raise_for_status()
        return response.json().get("text", "")

    async def transcribe_stream(
        self,
        audio_chunks: AsyncIterator[bytes],
        content_type: str,
        language: str | None = None,
        sample_rate_hertz: int = 16000,
    ) -> AsyncIterator[tuple[str, bool]]:
        url = f"{ELEVENLABS_STREAM_URL}?model_id=scribe_v2_realtime"
        if language:
            url += f"&language_code={language}"
        headers = {"xi-api-key": self._api_key}
        async with websockets.connect(url, additional_headers=headers) as ws:

            async def _send_audio() -> None:
                async for chunk in audio_chunks:
                    await ws.send(
                        json.dumps(
                            {
                                "message_type": "input_audio_chunk",
                                "audio_base_64": base64.b64encode(chunk).decode("ascii"),
                                "sample_rate": sample_rate_hertz,
                                "commit": False,
                            }
                        )
                    )
                await ws.send(json.dumps({"message_type": "input_audio_chunk", "audio_base_64": "", "commit": True}))

            sender_task = asyncio.create_task(_send_audio())
            try:
                async for raw in ws:
                    msg = json.loads(raw)
                    message_type = msg.get("message_type")
                    text = msg.get("text", "")
                    if not text:
                        continue
                    if message_type == "committed_transcript":
                        yield text, True
                    elif message_type == "partial_transcript":
                        yield text, False
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                if not sender_task.done():
                    sender_task.cancel()
