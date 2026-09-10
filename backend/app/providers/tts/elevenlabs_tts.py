from collections.abc import AsyncIterator

import httpx

from app.config import settings
from app.providers.tts.base import TTSProvider

ELEVENLABS_URL_TEMPLATE = "https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"

# Rachel — a default ElevenLabs voice, used when the agent config doesn't specify one.
DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"


ELEVENLABS_VOICES_URL = "https://api.elevenlabs.io/v1/voices"


class ElevenLabsTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._api_key = api_key

    def list_voices(self) -> list[dict]:
        response = httpx.get(ELEVENLABS_VOICES_URL, headers={"xi-api-key": self._api_key}, timeout=15.0)
        response.raise_for_status()
        return [{"id": v["voice_id"], "name": v.get("name", v["voice_id"])} for v in response.json().get("voices", [])]

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        params = {}
        if output_format == "pcm":
            # 16-bit mono raw PCM, no container — matches Vobiz's playAudio requirements.
            # ElevenLabs supports requesting the target rate directly (pcm_8000/16000/24000/...),
            # so this stays in sync with settings.tts_output_sample_rate with no local resampling.
            params["output_format"] = f"pcm_{settings.tts_output_sample_rate}"

        response = httpx.post(
            ELEVENLABS_URL_TEMPLATE.format(voice_id=voice or DEFAULT_VOICE_ID),
            headers={"xi-api-key": self._api_key},
            params=params,
            json={"text": text, "model_id": "eleven_multilingual_v2"},
            timeout=30.0,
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

        async with httpx.AsyncClient(timeout=30.0) as client:
            async with client.stream(
                "POST",
                ELEVENLABS_URL_TEMPLATE.format(voice_id=voice or DEFAULT_VOICE_ID),
                headers={"xi-api-key": self._api_key},
                params=params,
                json={"text": text, "model_id": "eleven_multilingual_v2"},
            ) as response:
                response.raise_for_status()
                async for chunk in response.aiter_bytes():
                    if chunk:
                        yield chunk
