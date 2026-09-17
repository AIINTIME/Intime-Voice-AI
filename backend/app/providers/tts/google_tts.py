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
GOOGLE_TTS_VOICES_URL = "https://texttospeech.googleapis.com/v1/voices"
# Google's full catalog is 500+ entries across every supported language — restrict the picker
# to English by default so the dropdown stays usable; the languageCode is still returned per
# voice so a future per-agent language filter could widen this.
_VOICES_LANGUAGE_FILTER = "en"


class GoogleTTS(TTSProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, language_code: str = "en-US"):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._language_code = language_code
        # Persistent client — avoids a fresh TCP+TLS handshake per call.
        self._client = httpx.Client(timeout=30.0)

    def list_voices(self) -> list[dict]:
        response = self._client.get(
            GOOGLE_TTS_VOICES_URL, params={"key": self._api_key, "languageCode": _VOICES_LANGUAGE_FILTER}, timeout=15.0
        )
        response.raise_for_status()
        voices = []
        for v in response.json().get("voices", []):
            languages = v.get("languageCodes", [])
            voices.append(
                {
                    "id": v["name"],
                    "name": v["name"],
                    "language": languages[0] if languages else None,
                    "gender": v.get("ssmlGender", "").lower() or None,
                }
            )
        return voices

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
        response = self._client.post(GOOGLE_TTS_URL, params={"key": self._api_key}, json=body)
        response.raise_for_status()
        audio_bytes = base64.b64decode(response.json()["audioContent"])
        content_type = "audio/x-l16" if output_format == "pcm" else "audio/mpeg"
        return audio_bytes, content_type
