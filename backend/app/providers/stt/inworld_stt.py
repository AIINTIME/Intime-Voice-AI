import asyncio
import base64
import json
import logging
from collections.abc import AsyncIterator

import httpx
import websockets

from app.providers.stt.base import STTProvider

logger = logging.getLogger("inworld_stt")

# Verified directly against Inworld's published API reference and their own
# inworld-ai/inworld-api-examples repo (stt/python/example_stt.py, example_stt_websocket.py) —
# both the synchronous endpoint and the streaming message shapes below match those examples
# exactly, not guessed from general knowledge.
INWORLD_TRANSCRIBE_URL = "https://api.inworld.ai/stt/v1/transcribe"
INWORLD_STREAM_URL = "wss://api.inworld.ai/stt/v1/transcribe:streamBidirectional"
DEFAULT_MODEL_ID = "inworld/inworld-stt-1"

# Inworld doesn't proactively close the socket once it's done producing results for the audio
# it's received — confirmed empirically (a live test hung indefinitely waiting on `async for
# raw in ws`). Their own reference client (inworld-ai/inworld-api-examples) uses a matching
# ~1.5s "silence threshold before closing" constant, then closes from the client side — this
# mirrors that: stop waiting for more results once nothing arrives for this long after all
# audio + endTurn has been sent, then close the connection ourselves.
RECEIVE_IDLE_TIMEOUT_S = 2.0


class InworldSTT(STTProvider):
    """The one STT provider here with genuine realtime (streaming) support — Inworld exposes a
    bidirectional WebSocket alongside the normal synchronous endpoint. INWORLD_API_KEY (see
    app/config.py) is already the final base64 `<api-key>:<api-secret>` value Inworld expects
    directly after "Basic " — no further encoding needed."""

    def __init__(self, provider_id: str, label: str, api_key: str, model_id: str = DEFAULT_MODEL_ID):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._model_id = model_id
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake per call.
        # transcribe_stream()'s raw websocket below stays per-call: tied to one utterance.
        self._client = httpx.Client(
            headers={"Authorization": f"Basic {api_key}", "Content-Type": "application/json"}, timeout=30.0
        )

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        """Normal mode — a single complete audio clip in, one transcript out."""
        body = {
            "transcribeConfig": {
                "modelId": self._model_id,
                "audioEncoding": "AUTO_DETECT",
                "language": language or "en-US",
            },
            "audioData": {"content": base64.b64encode(audio_bytes).decode("ascii")},
        }
        response = self._client.post(INWORLD_TRANSCRIBE_URL, json=body)
        response.raise_for_status()
        return response.json().get("transcription", {}).get("transcript", "")

    async def transcribe_stream(
        self,
        audio_chunks: AsyncIterator[bytes],
        content_type: str,
        language: str | None = None,
        sample_rate_hertz: int = 16000,
    ) -> AsyncIterator[tuple[str, bool]]:
        """Realtime mode — feeds raw LINEAR16 PCM chunks to Inworld as they arrive and yields
        (transcript, is_final) as Inworld produces interim/final results, so a transcript can
        start forming before the caller has finished talking."""
        headers = {"Authorization": f"Basic {self._api_key}"}
        async with websockets.connect(INWORLD_STREAM_URL, additional_headers=headers) as ws:
            await ws.send(
                json.dumps(
                    {
                        "transcribeConfig": {
                            "modelId": self._model_id,
                            "audioEncoding": "LINEAR16",
                            "sampleRateHertz": sample_rate_hertz,
                            "numberOfChannels": 1,
                            "language": language or "en-US",
                        }
                    }
                )
            )

            async def _send_audio() -> None:
                async for chunk in audio_chunks:
                    await ws.send(json.dumps({"audioChunk": {"content": base64.b64encode(chunk).decode("ascii")}}))
                await ws.send(json.dumps({"endTurn": {}}))

            sender_task = asyncio.create_task(_send_audio())
            try:
                while True:
                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                    except asyncio.TimeoutError:
                        # Inworld doesn't proactively close once it's done — treat a quiet
                        # period after all our audio has been sent as "no more results coming".
                        if sender_task.done():
                            break
                        continue
                    msg = json.loads(raw)
                    if "error" in msg:
                        logger.warning("Inworld STT stream error: %s", msg["error"])
                        continue
                    transcription = msg.get("result", {}).get("transcription")
                    if not transcription:
                        continue
                    text = transcription.get("transcript", "")
                    is_final = transcription.get("isFinal", False)
                    if text:
                        yield text, is_final
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                if not sender_task.done():
                    sender_task.cancel()
                try:
                    await ws.send(json.dumps({"closeStream": {}}))
                except Exception:
                    pass
