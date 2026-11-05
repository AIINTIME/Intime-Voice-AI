from app.config import settings
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.tts import models
from app.providers.tts.base import TTSProvider
from app.providers.tts.cartesia_tts import CartesiaTTS
from app.providers.tts.deepgram_tts import DeepgramTTS
from app.providers.tts.elevenlabs_tts import ElevenLabsTTS
from app.providers.tts.google_tts import GoogleTTS
from app.providers.tts.inworld_tts import InworldTTS
from app.providers.tts.openai_tts import OpenAITTS
from app.providers.tts.sarvam_tts import SarvamTTS
from app.providers.tts.soniox_tts import SonioxTTS

_HAS_ADAPTER = {
    "openai-tts",
    "elevenlabs",
    "openai-gpt-4o-mini-tts",
    "openai-tts-hd",
    "cartesia-sonic",
    "inworld-tts-1",
    "google-tts",
    "deepgram-aura",
    "sarvam-bulbul",
    "soniox-tts",
}

# Providers whose synthesize_stream() is a genuine realtime implementation, not just
# TTSProvider's default (blocking synthesize() in a thread, yielded as one chunk).
_SUPPORTS_STREAMING = {
    "openai-tts",
    "openai-gpt-4o-mini-tts",
    "openai-tts-hd",
    "elevenlabs",
    "cartesia-sonic",
    "inworld-tts-1",
    "deepgram-aura",
    "sarvam-bulbul",
    "soniox-tts",
}

CATALOG: dict[str, dict] = {
    "openai-tts": {"label": "OpenAI — TTS", "configured": bool(settings.openai_api_key)},
    "elevenlabs": {"label": "ElevenLabs", "configured": bool(settings.elevenlabs_api_key)},
    # OpenAI's newest TTS model — more natural/steerable, supports natural-language style
    # instructions (e.g. "speak like a mindfulness teacher").
    "openai-gpt-4o-mini-tts": {"label": "OpenAI — GPT-4o mini TTS", "configured": bool(settings.openai_api_key)},
    "openai-tts-hd": {"label": "OpenAI — TTS HD", "configured": bool(settings.openai_api_key)},
    "cartesia-sonic": {"label": "Cartesia — Sonic", "configured": bool(settings.cartesia_api_key)},
    "inworld-tts-1": {"label": "Inworld — TTS 1", "configured": bool(settings.inworld_api_key)},
    "google-tts": {"label": "Google — TTS", "configured": bool(settings.google_stt_api_key)},
    "deepgram-aura": {"label": "Deepgram — Aura", "configured": bool(settings.deepgram_api_key)},
    "sarvam-bulbul": {"label": "Sarvam — Bulbul", "configured": bool(settings.sarvam_api_key)},
    "soniox-tts": {"label": "Soniox — TTS", "configured": bool(settings.soniox_api_key)},
}
for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER
    _meta["streaming"] = _pid in _SUPPORTS_STREAMING

_instances: dict[str, TTSProvider] = {}


def list_providers() -> list[dict]:
    return [{"id": pid, **meta} for pid, meta in CATALOG.items()]


def get_tts_provider(provider_id: str) -> TTSProvider:
    if provider_id not in CATALOG:
        raise ProviderUnknown(provider_id)
    if not CATALOG[provider_id]["configured"]:
        raise ProviderNotConfigured(provider_id)

    if provider_id in _instances:
        return _instances[provider_id]

    label = CATALOG[provider_id]["label"]
    if provider_id == "openai-tts":
        instance: TTSProvider = OpenAITTS(provider_id, label, models.OPENAI_TTS_MODEL, settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "elevenlabs":
        instance = ElevenLabsTTS(provider_id, label, settings.elevenlabs_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-gpt-4o-mini-tts":
        instance = OpenAITTS(provider_id, label, models.OPENAI_MINI_TTS_MODEL, settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-tts-hd":
        instance = OpenAITTS(provider_id, label, models.OPENAI_TTS_HD_MODEL, settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "cartesia-sonic":
        instance = CartesiaTTS(provider_id, label, models.CARTESIA_MODEL, settings.cartesia_api_key)  # type: ignore[arg-type]
    elif provider_id == "inworld-tts-1":
        instance = InworldTTS(provider_id, label, settings.inworld_api_key)  # type: ignore[arg-type]
    elif provider_id == "google-tts":
        instance = GoogleTTS(provider_id, label, settings.google_stt_api_key)  # type: ignore[arg-type]
    elif provider_id == "deepgram-aura":
        instance = DeepgramTTS(provider_id, label, "aura-2-thalia-en", settings.deepgram_api_key)  # type: ignore[arg-type]
    elif provider_id == "sarvam-bulbul":
        instance = SarvamTTS(provider_id, label, models.SARVAM_MODEL, settings.sarvam_api_key)  # type: ignore[arg-type]
    elif provider_id == "soniox-tts":
        instance = SonioxTTS(provider_id, label, models.SONIOX_MODEL, settings.soniox_api_key)  # type: ignore[arg-type]
    else:
        raise ProviderNotConfigured(provider_id)

    _instances[provider_id] = instance
    return instance
