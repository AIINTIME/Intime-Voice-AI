import asyncio
import base64
import json
from collections.abc import AsyncIterator

import httpx
import websockets

from app.config import settings
from app.providers.tts.base import TTSProvider

# Verified against Sarvam's current API reference (docs.sarvam.ai/api-reference/text-to-speech/
# convert for batch; docs.sarvam.ai/api-reference-docs/text-to-speech/stream for the websocket
# protocol). Same api-subscription-key header convention as the existing sarvam_stt.py adapter.
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
SARVAM_TTS_STREAM_URL = "wss://api.sarvam.ai/text-to-speech/ws"
# "anushka" (a valid bulbul:v2 speaker) doesn't exist on bulbul:v3 — confirmed via a live 400
# response listing v3's actual speaker set, which "anand" is part of.
DEFAULT_SPEAKER = "anand"
# bulbul:v3's full speaker set — confirmed live via that same 400 response body (Sarvam has no
# separate "list voices" API; the speaker set is a fixed enum per model, same as Deepgram Aura).
_V3_SPEAKERS = [
    "aditya", "ritu", "ashutosh", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya",
    "amit", "dev", "ishita", "shreya", "ratan", "varun", "manan", "sumit", "roopa", "kabir",
    "aayan", "shubh", "advait", "anand", "tanya", "tarun", "sunny", "mani", "gokul", "vijay",
    "shruti", "suhani", "mohit", "kavitha", "rehan", "soham", "rupali",
]
_VOICES = [{"id": name, "name": name.capitalize(), "language": "en-IN"} for name in _V3_SPEAKERS]
RECEIVE_IDLE_TIMEOUT_S = 5.0


class SarvamTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._api_key = api_key
        # Persistent client for the batch endpoint — avoids a fresh TCP+TLS handshake per call.
        # synthesize_stream()'s raw websocket below stays per-call: tied to one utterance.
        self._client = httpx.Client(headers={"api-subscription-key": api_key}, timeout=30.0)

    def list_voices(self) -> list[dict]:
        # Only bulbul:v3 is wired up in the registry today; this list is specific to that model.
        return _VOICES if self._model == "bulbul:v3" else []

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        codec = "wav" if output_format == "pcm" else "mp3"
        body = {
            "text": text,
            "target_language_code": "en-IN",
            "speaker": voice or DEFAULT_SPEAKER,
            "model": self._model,
            "output_audio_codec": codec,
        }
        if output_format == "pcm":
            body["speech_sample_rate"] = settings.tts_output_sample_rate
        response = self._client.post(SARVAM_TTS_URL, json=body)
        response.raise_for_status()
        audios = response.json().get("audios", [])
        audio_bytes = base64.b64decode(audios[0]) if audios else b""
        content_type = "audio/wav" if output_format == "pcm" else "audio/mpeg"
        return audio_bytes, content_type

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        headers = {"api-subscription-key": self._api_key}
        async with websockets.connect(SARVAM_TTS_STREAM_URL, additional_headers=headers) as ws:
            await ws.send(
                json.dumps(
                    {
                        "type": "config",
                        "data": {
                            "model": self._model,
                            "language_code": "en-IN",
                            "speaker": voice or DEFAULT_SPEAKER,
                            "output_audio_codec": "wav" if output_format == "pcm" else "mp3",
                            **(
                                {"speech_sample_rate": str(settings.tts_output_sample_rate)}
                                if output_format == "pcm"
                                else {}
                            ),
                        },
                    }
                )
            )
            await ws.send(json.dumps({"type": "text", "data": {"text": text}}))
            await ws.send(json.dumps({"type": "flush"}))
            while True:
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=RECEIVE_IDLE_TIMEOUT_S)
                except (asyncio.TimeoutError, websockets.exceptions.ConnectionClosed):
                    break
                msg = json.loads(raw)
                if msg.get("type") == "audio":
                    audio_b64 = msg.get("data", {}).get("audio")
                    if audio_b64:
                        yield base64.b64decode(audio_b64)
