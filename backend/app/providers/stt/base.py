from abc import ABC, abstractmethod


class STTProvider(ABC):
    id: str
    label: str

    @abstractmethod
    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        """Return the transcribed text for a single audio clip (non-streaming, for Phase 1's
        'Test Retrieval'-style preview endpoints — not the real-time call pipeline)."""
        ...
