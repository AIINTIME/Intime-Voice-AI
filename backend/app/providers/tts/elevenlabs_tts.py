from collections.abc import AsyncIterator

import httpx

from app.config import settings
from app.providers.tts import models
from app.providers.tts.base import TTSProvider

ELEVENLABS_URL_TEMPLATE = "https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
ELEVENLABS_VOICES_URL = "https://api.elevenlabs.io/v1/voices"

# Rachel — a default ElevenLabs voice, used when the agent config doesn't specify one.
DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"

# eleven_flash_v2_5 is ElevenLabs' dedicated low-latency tier (~75ms model latency, per their
# docs) — this was previously hardcoded to eleven_multilingual_v2 (their quality tier, several
# times slower), which was a direct, unexamined contributor to overall turn latency. Kept
# parameterized (like every other TTS adapter's model) rather than hardcoded again, so a future
# agent-level quality/speed choice is just a constructor arg away.
DEFAULT_MODEL_ID = models.ELEVENLABS_MODEL


class ElevenLabsTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, model_id: str = DEFAULT_MODEL_ID):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._model_id = model_id
        # Persistent clients instead of one-off httpx.post()/httpx.AsyncClient() per call — a
        # fresh client means a fresh TCP+TLS handshake every single turn (confirmed as the norm
        # across nearly every non-OpenAI/Anthropic-SDK adapter in this codebase), typically
        # 100-300ms of pure overhead on top of the actual request every time.
        self._client = httpx.Client(headers={"xi-api-key": api_key}, timeout=30.0)
        self._async_client = httpx.AsyncClient(headers={"xi-api-key": api_key}, timeout=30.0)

    def list_voices(self) -> list[dict]:
        response = self._client.get(ELEVENLABS_VOICES_URL, timeout=15.0)
        response.raise_for_status()
        return [{"id": v["voice_id"], "name": v.get("name", v["voice_id"])} for v in response.json().get("voices", [])]

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        params = {}
        if output_format == "pcm":
            # 16-bit mono raw PCM, no container — matches Vobiz's playAudio requirements.
            # ElevenLabs supports requesting the target rate directly (pcm_8000/16000/24000/...),
            # so this stays in sync with settings.tts_output_sample_rate with no local resampling.
            params["output_format"] = f"pcm_{settings.tts_output_sample_rate}"

        response = self._client.post(
            ELEVENLABS_URL_TEMPLATE.format(voice_id=voice or DEFAULT_VOICE_ID),
            params=params,
            json={"text": text, "model_id": self._model_id},
        )
        response.raise_for_status()
        content_type = "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
        return response.content, content_type

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        params = {}
        if output_format == "pcm":
            params["output_format"] = f"pcm_{settings.tts_output_sample_rate}"

        async with self._async_client.stream(
            "POST",
            ELEVENLABS_URL_TEMPLATE.format(voice_id=voice or DEFAULT_VOICE_ID),
            params=params,
            json={"text": text, "model_id": self._model_id},
        ) as response:
            response.raise_for_status()
            async for chunk in response.aiter_bytes():
                if chunk:
                    yield chunk
