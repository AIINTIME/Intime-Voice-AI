from collections.abc import AsyncIterator

import httpx

from app.providers.tts.base import TTSProvider

ELEVENLABS_URL_TEMPLATE = "https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"

# Rachel — a default ElevenLabs voice, used when the agent config doesn't specify one.
DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"


class ElevenLabsTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._api_key = api_key

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        params = {}
        if output_format == "pcm":
            # 24kHz 16-bit mono raw PCM, no container — matches Vobiz's playAudio requirements.
            params["output_format"] = "pcm_24000"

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
            params["output_format"] = "pcm_24000"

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
