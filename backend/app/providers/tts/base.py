import asyncio
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator


class TTSProvider(ABC):
    id: str
    label: str

    def list_voices(self) -> list[dict]:
        """Returns this vendor's selectable voices as [{"id", "name", "language", "gender"}, ...]
        (language/gender optional per vendor). Default: no picker — the provider always uses its
        own built-in default voice when `voice=None` is passed to synthesize(). Override in a
        subclass for any vendor with a real, selectable voice catalog."""
        return []

    @abstractmethod
    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        """Return (audio_bytes, content_type) for the spoken version of `text`.

        output_format=None keeps each provider's default (mp3, for browser playback in the
        playground endpoints); output_format="pcm" returns raw 16-bit PCM at 24kHz, mono,
        suitable for Vobiz's playAudio event on a live call.
        """
        ...

    async def synthesize_stream(
        self, text: str, voice: str | None = None, output_format: str | None = None
    ) -> AsyncIterator[bytes]:
        """Yields audio bytes incrementally as they're synthesized, so playback can start
        before the whole clip is ready. Default implementation for a provider without native
        streaming support: runs the existing blocking synthesize() in a thread and yields the
        whole clip as one chunk. Override in a subclass for real streaming."""
        audio_bytes, _content_type = await asyncio.to_thread(self.synthesize, text, voice, output_format)
        if audio_bytes:
            yield audio_bytes
