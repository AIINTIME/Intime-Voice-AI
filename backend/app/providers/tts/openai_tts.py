from collections.abc import AsyncIterator

from openai import AsyncOpenAI, OpenAI

from app.providers.tts.base import TTSProvider


class OpenAITTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, model: str, api_key: str):
        self.id = provider_id
        self.label = label
        self._model = model
        self._client = OpenAI(api_key=api_key)
        self._async_client = AsyncOpenAI(api_key=api_key)

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        if output_format == "pcm":
            # 24kHz 16-bit mono raw PCM, no container — matches Vobiz's playAudio requirements.
            response = self._client.audio.speech.create(
                model=self._model, voice=voice or "alloy", input=text, response_format="pcm"
            )
            return response.content, "audio/x-l16"

        response = self._client.audio.speech.create(model=self._model, voice=voice or "alloy", input=text)
        return response.content, "audio/mpeg"

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        response_format = "pcm" if output_format == "pcm" else "mp3"
        async with self._async_client.audio.speech.with_streaming_response.create(
            model=self._model, voice=voice or "alloy", input=text, response_format=response_format
        ) as response:
            async for chunk in response.iter_bytes():
                if chunk:
                    yield chunk
