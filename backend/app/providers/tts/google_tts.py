import base64

import httpx

from app.config import settings
from app.providers.tts.base import TTSProvider

# Verified against Google's current REST docs (docs.cloud.google.com/text-to-speech/docs/
# reference/rest/v1/text/synthesize) — same simple API-key REST auth as google_stt.py. Google's
# real streaming synthesis (streamingSynthesize) is gRPC-only, same limitation as Speech-to-Text
# — no plain-HTTP/WebSocket option — so this is batch-mode only; synthesize_stream falls back to
# TTSProvider's default (blocking synthesize() in a thread, yielded as one chunk).
GOOGLE_TTS_URL = "https://texttospeech.googleapis.com/v1/text:synthesize"


class GoogleTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, language_code: str = "en-US"):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._language_code = language_code

    def synthesize(self, text: str, voice: str | None = None, output_format: str | None = None) -> tuple[bytes, str]:
        encoding = "LINEAR16" if output_format == "pcm" else "MP3"
        body = {
            "input": {"text": text},
            "voice": {"languageCode": self._language_code, "name": voice} if voice else {"languageCode": self._language_code},
            "audioConfig": {
                "audioEncoding": encoding,
                **({"sampleRateHertz": settings.tts_output_sample_rate} if output_format == "pcm" else {}),
            },
        }
        response = httpx.post(GOOGLE_TTS_URL, params={"key": self._api_key}, json=body, timeout=30.0)
        response.raise_for_status()
        audio_bytes = base64.b64decode(response.json()["audioContent"])
        content_type = "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
        return audio_bytes, content_type
