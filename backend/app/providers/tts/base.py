from abc import ABC, abstractmethod


class TTSProvider(ABC):
    id: str
    label: str

    @abstractmethod
    def synthesize(self, text: str, voice: str | None = None) -> tuple[bytes, str]:
        """Return (audio_bytes, content_type) for the spoken version of `text`."""
        ...
