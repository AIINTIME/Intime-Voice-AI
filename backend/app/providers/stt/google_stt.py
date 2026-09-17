import base64

import httpx

from app.providers.stt.base import STTProvider

# Verified against Google's current REST docs (docs.cloud.google.com/speech-to-text/docs/reference/rest,
# docs.cloud.google.com/speech-to-text/docs/v1/authentication): the v1 speech:recognize endpoint
# accepts a plain API key as a query param — no OAuth/service-account setup needed, consistent
# with every other adapter in this file being a simple API-key REST call.
GOOGLE_STT_URL = "https://speech.googleapis.com/v1/speech:recognize"

# Google's real-time transcription (interim results while the caller is still talking) is only
# available via StreamingRecognize over gRPC — there is no plain-HTTP/WebSocket streaming REST
# API (confirmed in their docs). Adding that would mean a new grpc/google-cloud-speech
# dependency, inconsistent with every other provider here being a lightweight httpx call. This
# adapter is "normal" (batch) mode only; transcribe_stream falls back to STTProvider's default
# (buffer everything, then one blocking transcribe() call) rather than pretending to stream.
_ENCODING_BY_CONTENT_TYPE = {
    "audio/wav": "LINEAR16",
    "audio/x-wav": "LINEAR16",
    "audio/mpeg": "MP3",
    "audio/webm": "WEBM_OPUS",
}


class GoogleSTT(STTProvider):
    def __init__(self, provider_id: str, label: str, api_key: str, sample_rate_hertz: int = 16000):
        self.id = provider_id
        self.label = label
        self._api_key = api_key
        self._sample_rate_hertz = sample_rate_hertz
        # Persistent client — avoids a fresh TCP+TLS handshake per call.
        self._client = httpx.Client(timeout=30.0)

    def transcribe(self, audio_bytes: bytes, content_type: str, language: str | None = None) -> str:
        encoding = _ENCODING_BY_CONTENT_TYPE.get(content_type.split(";")[0].strip(), "LINEAR16")
        body = {
            "config": {
                "encoding": encoding,
                "sampleRateHertz": self._sample_rate_hertz,
                "languageCode": language or "en-US",
            },
            "audio": {"content": base64.b64encode(audio_bytes).decode("ascii")},
        }
        response = self._client.post(GOOGLE_STT_URL, params={"key": self._api_key}, json=body)
        response.raise_for_status()
        results = response.json().get("results", [])
        if not results:
            return ""
        return results[0]["alternatives"][0]["transcript"]
