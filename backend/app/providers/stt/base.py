import asyncio
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator


class STTProvider(ABC):
    id: str
    label: str

    @abstractmethod
    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        """Return the transcribed text for a single, already-complete audio clip ("normal"
        mode) — the caller has finished speaking and the whole utterance is available upfront."""
        ...

    async def transcribe_stream(
        self, audio_chunks: AsyncIterator[bytes], content_type: str, language: str | None = None
    ) -> AsyncIterator[tuple[str, bool]]:
        """Realtime mode: consumes an async stream of raw audio chunks as they arrive (the
        caller may still be talking) and yields (text, is_final) results incrementally, so a
        transcript can start forming before the utterance ends.

        Default implementation for a provider with no native streaming support: buffers the
        whole `audio_chunks` iterator, then runs the existing blocking transcribe() once
        everything has arrived and yields it as a single final result — functionally
        equivalent to normal mode, just behind the streaming interface. Override in a subclass
        for genuine incremental (interim + final) transcription."""
        buffer = bytearray()
        async for chunk in audio_chunks:
            buffer.extend(chunk)
        text = await asyncio.to_thread(self.transcribe, bytes(buffer), content_type, language)
        if text:
            yield text, True
