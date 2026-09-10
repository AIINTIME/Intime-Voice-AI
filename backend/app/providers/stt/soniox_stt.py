import asyncio
import base64
import json
import time
from collections.abc import AsyncIterator

import httpx
import websockets

from app.providers.stt.base import STTProvider

# Verified against Soniox's current API reference (soniox.com/docs/api-reference/stt/
# websocket-api for streaming; soniox.com/docs/stt/async/async-transcription for batch).
SONIOX_API_BASE = "https://api.soniox.com/v1"
SONIOX_STREAM_URL = "wss://stt-rt.soniox.com/transcribe-websocket"

# Batch mode has no single-request endpoint — it's an upload-then-poll job, so this bounds how
# long we'll wait for the job to finish before giving up (matches this codebase's other
# blocking-call timeouts being in the tens-of-seconds range, not indefinite).
POLL_TIMEOUT_S = 60.0
POLL_INTERVAL_S = 1.0


class SonioxSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, batch_model: str = "stt-async-v5", rt_model: str = "stt-rt-v5"):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._batch_model = batch_model
        self._rt_model = rt_model

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        headers = {"Authorization": f"Bearer {self._api_key}"}
        with httpx.Client(timeout=30.0) as client:
            upload = client.post(
                f"{SONIOX_API_BASE}/files", headers=headers, files={"file": ("audio", audio_bytes, content_type)}
            )
            upload.raise_for_status()
            file_id = upload.json()["id"]

            body = {"model": self._batch_model, "file_id": file_id}
            if language:
                body["language_hints"] = [language]
            job = client.post(f"{SONIOX_API_BASE}/transcriptions", headers=headers, json=body)
            job.raise_for_status()
            transcription_id = job.json()["id"]

            deadline = time.monotonic() + POLL_TIMEOUT_S
            while time.monotonic() < deadline:
                status_resp = client.get(f"{SONIOX_API_BASE}/transcriptions/{transcription_id}", headers=headers)
                status_resp.raise_for_status()
                status = status_resp.json().get("status")
                if status == "completed":
                    break
                if status == "error":
                    return ""
                time.sleep(POLL_INTERVAL_S)
            else:
                return ""

            transcript_resp = client.get(
                f"{SONIOX_API_BASE}/transcriptions/{transcription_id}/transcript", headers=headers
            )
            transcript_resp.raise_for_status()
            tokens = transcript_resp.json().get("tokens", [])
            return "".join(t.get("text", "") for t in tokens).strip()

    async def transcribe_stream(
        self,
        audio_chunks: AsyncIterator[bytes],
        content_type: str,
        language: str | None = None,
        sample_rate_hertz: int = 16000,
    ) -> AsyncIterator[tuple[str, bool]]:
        async with websockets.connect(SONIOX_STREAM_URL) as ws:
            await ws.send(
                json.dumps(
                    {
                        "api_key": self._api_key,
                        "model": self._rt_model,
                        "audio_format": "pcm_s16le",
                        "sample_rate": sample_rate_hertz,
                        "num_channels": 1,
                        "language_hints": [language] if language else [],
                    }
                )
            )

            async def _send_audio() -> None:
                async for chunk in audio_chunks:
                    await ws.send(base64.b64encode(chunk).decode("ascii"))
                # An empty frame is Soniox's documented end-of-audio signal.
                await ws.send("")

            sender_task = asyncio.create_task(_send_audio())
            try:
                async for raw in ws:
                    msg = json.loads(raw)
                    if msg.get("finished"):
                        break
                    tokens = msg.get("tokens", [])
                    if not tokens:
                        continue
                    finals = [t["text"] for t in tokens if t.get("is_final")]
                    non_finals = [t["text"] for t in tokens if not t.get("is_final")]
                    if finals:
                        yield "".join(finals), True
                    if non_finals:
                        yield "".join(non_finals), False
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                if not sender_task.done():
                    sender_task.cancel()
