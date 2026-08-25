from app.config import settings
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.stt.base import STTProvider
from app.providers.stt.openai_stt import OpenAISTT
from app.providers.stt.sarvam_stt import SarvamSTT

_HAS_ADAPTER = {
    "sarvam-saaras-v3",
    "openai-gpt-4o-transcribe",
    "openai-mini-transcribe",
    "openai-gpt-transcribe",
    "openai-whisper-1",
}

CATALOG: dict[str, dict] = {
    "sarvam-saaras-v3": {"label": "Sarvam — Saaras v3", "configured": bool(settings.sarvam_api_key)},
    "openai-gpt-4o-transcribe": {"label": "OpenAI — GPT-4o Transcribe", "configured": bool(settings.openai_api_key)},
    "openai-mini-transcribe": {"label": "OpenAI — Mini Transcribe", "configured": bool(settings.openai_api_key)},
    # OpenAI's newest, now-recommended default transcription model (July 2026) — supersedes
    # whisper-1/gpt-4o-transcribe/gpt-4o-mini-transcribe as their suggested first choice.
    "openai-gpt-transcribe": {"label": "OpenAI — GPT Transcribe", "configured": bool(settings.openai_api_key)},
    "openai-whisper-1": {"label": "OpenAI — Whisper", "configured": bool(settings.openai_api_key)},
    "google-stt": {"label": "Google STT", "configured": bool(settings.google_stt_api_key)},
    "inworld-stt-1": {"label": "Inworld — STT 1", "configured": bool(settings.inworld_api_key)},
}
for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER

_instances: dict[str, STTProvider] = {}


def list_providers() -> list[dict]:
    return [{"id": pid, **meta} for pid, meta in CATALOG.items()]


def get_stt_provider(provider_id: str) -> STTProvider:
    if provider_id not in CATALOG:
        raise ProviderUnknown(provider_id)
    if not CATALOG[provider_id]["configured"]:
        raise ProviderNotConfigured(provider_id)

    if provider_id in _instances:
        return _instances[provider_id]

    label = CATALOG[provider_id]["label"]
    if provider_id == "sarvam-saaras-v3":
        instance: STTProvider = SarvamSTT(provider_id, label, "saaras:v3", settings.sarvam_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-gpt-4o-transcribe":
        instance = OpenAISTT(provider_id, label, "gpt-4o-transcribe", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-mini-transcribe":
        instance = OpenAISTT(provider_id, label, "gpt-4o-mini-transcribe", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-gpt-transcribe":
        instance = OpenAISTT(provider_id, label, "gpt-transcribe", settings.openai_api_key)  # type: ignore[arg-type]
    elif provider_id == "openai-whisper-1":
        instance = OpenAISTT(provider_id, label, "whisper-1", settings.openai_api_key)  # type: ignore[arg-type]
    else:
        raise ProviderNotConfigured(provider_id)

    _instances[provider_id] = instance
    return instance
