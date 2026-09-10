import audioop
from collections.abc import AsyncIterator

from openai import AsyncOpenAI, OpenAI

from app.config import settings
from app.providers.tts.base import TTSProvider

# OpenAI's response_format="pcm" is always 16-bit mono at this fixed rate — not configurable via
# their API. To match settings.tts_output_sample_rate (see config.py — Vobiz's docs warn a 24kHz
# outbound payload isn't guaranteed to reach the handset at 24kHz, which is the likely source of
# reported buzzing on real calls) we resample it ourselves with the stdlib audioop module.
OPENAI_PCM_SAMPLE_RATE = 24000


# Verified against OpenAI's current TTS voice list (developers.openai.com/api/docs/guides/
# text-to-speech) — the original 9 work on every model; the newer 4 (ballad/verse/marin/cedar)
# are gpt-4o-mini-tts only, but listing them everywhere is harmless (an unsupported voice name
# would just fail at synthesis time same as any other invalid param, not silently misbehave).
_VOICES = [
    {"id": "alloy", "name": "Alloy"},
    {"id": "ash", "name": "Ash"},
    {"id": "ballad", "name": "Ballad"},
    {"id": "cedar", "name": "Cedar"},
    {"id": "coral", "name": "Coral"},
    {"id": "echo", "name": "Echo"},
    {"id": "fable", "name": "Fable"},
    {"id": "marin", "name": "Marin"},
    {"id": "nova", "name": "Nova"},
    {"id": "onyx", "name": "Onyx"},
    {"id": "sage", "name": "Sage"},
    {"id": "shimmer", "name": "Shimmer"},
    {"id": "verse", "name": "Verse"},
]


class OpenAITTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = OpenAI(api_key=api_key)
        self._async_client = AsyncOpenAI(api_key=api_key)

    def list_voices(self) -> list[dict]:
        return _VOICES

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        if output_format == "pcm":
            # 16-bit mono raw PCM, no container — matches Vobiz's playAudio requirements.
            response = self._client.audio.speech.create(
                model=self._model, voice=voice or "alloy", input=text, response_format="pcm"
            )
            pcm_bytes = response.content
            target_rate = settings.tts_output_sample_rate
            if target_rate != OPENAI_PCM_SAMPLE_RATE:
                pcm_bytes, _ = audioop.ratecv(pcm_bytes, 2, 1, OPENAI_PCM_SAMPLE_RATE, target_rate, None)
            return pcm_bytes, "audio/x-l16"

        response = self._client.audio.speech.create(model=self._model, voice=voice or "alloy", input=text)
        return response.content, "audio/mpeg"

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        response_format = "pcm" if output_format == "pcm" else "mp3"
        target_rate = settings.tts_output_sample_rate
        needs_resample = output_format == "pcm" and target_rate != OPENAI_PCM_SAMPLE_RATE
        ratecv_state = None
        # 16-bit samples can straddle a chunk boundary — buffer any odd trailing byte so
        # audioop.ratecv (and the next chunk's leading byte) always sees whole samples.
        leftover = b""

        async with self._async_client.audio.speech.with_streaming_response.create(
            model=self._model, voice=voice or "alloy", input=text, response_format=response_format
        ) as response:
            async for chunk in response.iter_bytes():
                if not chunk:
                    continue
                if not needs_resample:
                    yield chunk
                    continue
                data = leftover + chunk
                usable_len = len(data) - (len(data) % 2)
                leftover = data[usable_len:]
                data = data[:usable_len]
                if not data:
                    continue
                resampled, ratecv_state = audioop.ratecv(
                    data, 2, 1, OPENAI_PCM_SAMPLE_RATE, target_rate, ratecv_state
                )
                yield resampled
