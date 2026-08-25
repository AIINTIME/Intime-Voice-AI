from app.config import settings
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.tts.base import TTSProvider
from app.providers.tts.elevenlabs_tts import ElevenLabsTTS
from app.providers.tts.openai_tts import OpenAITTS

_HAS_ADAPTER = {"openai-tts", "elevenlabs", "openai-gpt-4o-mini-tts", "openai-tts-hd"}

CATALOG: dict[str, dict] = {
    "openai-tts": {"label": "OpenAI — TTS", "configured": bool(settings.openai_api_key)},
    "elevenlabs": {"label": "ElevenLabs", "configured": bool(settings.elevenlabs_api_key)},
    # OpenAI's newest TTS model — more natural/steerable, supports natural-language style
    # instructions (e.g. "speak like a mindfulness teacher").
    "openai-gpt-4o-mini-tts": {"label": "OpenAI — GPT-4o mini TTS", "configured": bool(settings.openai_api_key)},
    "openai-tts-hd": {"label": "OpenAI — TTS HD", "configured": bool(settings.openai_api_key)},
}
for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER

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
        instance: TTSProvider = OpenAITTS(provider_id, label, "tts-1", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "elevenlabs":
        instance = ElevenLabsTTS(provider_id, label, settings.elevenlabs_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-gpt-4o-mini-tts":
        instance = OpenAITTS(provider_id, label, "gpt-4o-mini-tts", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-tts-hd":
        instance = OpenAITTS(provider_id, label, "tts-1-hd", settings.openai_api_key)  # type: ignore[arg-type]
    else:
        raise ProviderNotConfigured(provider_id)

    _instances[provider_id] = instance
    return instance
