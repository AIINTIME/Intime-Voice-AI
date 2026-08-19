from abc import ABC, abstractmethod


class TTSProvider(ABC):
    id: str
    label: str

    @abstractmethod
    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        """Return (audio_bytes, content_type) for the spoken version of `text`.

        output_format=None keeps each provider's default (mp3, for browser playback in the
        playground endpoints); output_format="pcm" returns raw 16-bit PCM at 24kHz, mono,
        suitable for Vobiz's playAudio event on a live call.
        """
        ...
