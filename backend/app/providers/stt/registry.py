from app.config import settings
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.stt.base import STTProvider
from app.providers.stt.cartesia_stt import CartesiaSTT
from app.providers.stt.deepgram_stt import DeepgramSTT
from app.providers.stt.elevenlabs_stt import ElevenLabsSTT
from app.providers.stt.google_stt import GoogleSTT
from app.providers.stt.inworld_stt import InworldSTT
from app.providers.stt.openai_stt import OpenAISTT
from app.providers.stt.sarvam_stt import SarvamSTT
from app.providers.stt.smallest_stt import SmallestSTT
from app.providers.stt.soniox_stt import SonioxSTT

_HAS_ADAPTER = {
    "sarvam-saaras-v3",
    "openai-gpt-4o-transcribe",
    "openai-mini-transcribe",
    "openai-gpt-transcribe",
    "openai-whisper-1",
    "google-stt",
    "inworld-stt-1",
    "deepgram-nova-3",
    "cartesia-ink-whisper",
    "cartesia-ink-2",
    "elevenlabs-scribe",
    "smallest-pulse",
    "soniox-realtime",
}

# Providers whose transcribe_stream() is a genuine realtime implementation, not just
# STTProvider's default (buffer everything, then one blocking call) — surfaced via
# list_providers() so the frontend can show a "Realtime" badge and know picking this provider
# changes turn-taking behavior, not just voice/accuracy.
_SUPPORTS_STREAMING = {
    "inworld-stt-1",
    "deepgram-nova-3",
    "cartesia-ink-whisper",
    "cartesia-ink-2",
    "elevenlabs-scribe",
    "smallest-pulse",
    "soniox-realtime",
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
    "deepgram-nova-3": {"label": "Deepgram — Nova-3", "configured": bool(settings.deepgram_api_key)},
    "cartesia-ink-whisper": {"label": "Cartesia — Ink-Whisper", "configured": bool(settings.cartesia_api_key)},
    "cartesia-ink-2": {"label": "Cartesia — Ink-2", "configured": bool(settings.cartesia_api_key)},
    "elevenlabs-scribe": {"label": "ElevenLabs — Scribe", "configured": bool(settings.elevenlabs_api_key)},
    "smallest-pulse": {"label": "Smallest AI — Pulse", "configured": bool(settings.smallest_api_key)},
    "soniox-realtime": {"label": "Soniox — Realtime STT", "configured": bool(settings.soniox_api_key)},
}
# app/livekit/provider_mapping.py has no case for whatever's listed here — no livekit-plugins-*
# package exists for it, and no project-local plugin has been written either (see
# app/livekit/smallest_stt.py for the one provider — Smallest AI's Pulse — that used to be in this
# set until a real plugin was written for it). LiveKit is the platform's only engine now, so an
# agent using a provider still listed here would simply fail at call time — this set/the
# `livekit_compatible` catalog flag is no longer consulted by any routing decision
# (app/routers/agents.py's _auto_select_realtime_engine always returns "livekit"), but is kept as
# a real, maintained record so the gap is visible in the provider catalog rather than only
# discovered by a failed call, and so a save-time rejection can be added back here if wanted.
_LIVEKIT_UNSUPPORTED: set[str] = set()

for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER
    _meta["streaming"] = _pid in _SUPPORTS_STREAMING
    _meta["livekit_compatible"] = _pid not in _LIVEKIT_UNSUPPORTED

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
    elif provider_id == "google-stt":
        instance = GoogleSTT(provider_id, label, settings.google_stt_api_key)  # type: ignore[arg-type]
    elif provider_id == "inworld-stt-1":
        instance = InworldSTT(provider_id, label, settings.inworld_api_key)  # type: ignore[arg-type]
    elif provider_id == "deepgram-nova-3":
        instance = DeepgramSTT(provider_id, label, "nova-3", settings.deepgram_api_key)  # type: ignore[arg-type]
    elif provider_id == "cartesia-ink-whisper":
        instance = CartesiaSTT(provider_id, label, "ink-whisper", settings.cartesia_api_key)  # type: ignore[arg-type]
    elif provider_id == "cartesia-ink-2":
        instance = CartesiaSTT(provider_id, label, "ink-2", settings.cartesia_api_key)  # type: ignore[arg-type]
    elif provider_id == "elevenlabs-scribe":
        instance = ElevenLabsSTT(provider_id, label, settings.elevenlabs_api_key)  # type: ignore[arg-type]
    elif provider_id == "smallest-pulse":
        instance = SmallestSTT(provider_id, label, "pulse", settings.smallest_api_key)  # type: ignore[arg-type]
    elif provider_id == "soniox-realtime":
        instance = SonioxSTT(provider_id, label, settings.soniox_api_key)  # type: ignore[arg-type]
    else:
        raise ProviderNotConfigured(provider_id)

    _instances[provider_id] = instance
    return instance
