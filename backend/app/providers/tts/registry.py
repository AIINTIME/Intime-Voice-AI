# This module only keeps the old fixed catalog (GET /api/providers) and the list of version codes this application has code for.
# It builds no client and reads no key for a call: STT and TTS clients are built from the Super Admin's registry
# (app/services/speech_resolver.py, app/services/speech_text.py, app/livekit/provider_mapping.py).

from app.config import settings

_HAS_ADAPTER = {
    "openai-tts",
    "elevenlabs",
    "elevenlabs-v3",
    "elevenlabs-v4",
    "openai-gpt-4o-mini-tts",
    "openai-tts-hd",
    "cartesia-sonic",
    "inworld-tts-1",
    "inworld-tts-2",
    "google-tts",
    "deepgram-aura",
    "sarvam-bulbul",
    "sarvam-bulbul-v4",
    "soniox-tts",
    "fish-audio-s2",
}

# Providers whose synthesize_stream() is a genuine realtime implementation, not just
# TTSProvider's default (blocking synthesize() in a thread, yielded as one chunk).
_SUPPORTS_STREAMING = {
    "openai-tts",
    "openai-gpt-4o-mini-tts",
    "openai-tts-hd",
    "elevenlabs",
    "elevenlabs-v3",
    "elevenlabs-v4",
    "cartesia-sonic",
    "inworld-tts-1",
    "inworld-tts-2",
    "deepgram-aura",
    "sarvam-bulbul",
    "sarvam-bulbul-v4",
    "soniox-tts",
}

CATALOG: dict[str, dict] = {
    "openai-tts": {"label": "OpenAI — TTS", "configured": bool(settings.openai_api_key)},
    "elevenlabs": {"label": "ElevenLabs", "configured": bool(settings.elevenlabs_api_key)},
    "elevenlabs-v3": {"label": "ElevenLabs — v3 Conversational", "configured": bool(settings.elevenlabs_api_key)},
    "elevenlabs-v4": {"label": "ElevenLabs — v4 Turbo", "configured": bool(settings.elevenlabs_api_key)},
    # OpenAI's newest TTS model — more natural/steerable, supports natural-language style
    # instructions (e.g. "speak like a mindfulness teacher").
    "openai-gpt-4o-mini-tts": {"label": "OpenAI — GPT-4o mini TTS", "configured": bool(settings.openai_api_key)},
    "openai-tts-hd": {"label": "OpenAI — TTS HD", "configured": bool(settings.openai_api_key)},
    "cartesia-sonic": {"label": "Cartesia — Sonic", "configured": bool(settings.cartesia_api_key)},
    "inworld-tts-1": {"label": "Inworld — TTS 1.5 Max", "configured": bool(settings.inworld_api_key)},
    "inworld-tts-2": {"label": "Inworld — TTS 2", "configured": bool(settings.inworld_api_key)},
    "google-tts": {"label": "Google — TTS", "configured": bool(settings.google_stt_api_key)},
    "deepgram-aura": {"label": "Deepgram — Aura", "configured": bool(settings.deepgram_api_key)},
    "sarvam-bulbul": {"label": "Sarvam — Bulbul v3", "configured": bool(settings.sarvam_api_key)},
    "sarvam-bulbul-v4": {"label": "Sarvam — Bulbul v4 Flash", "configured": bool(settings.sarvam_api_key)},
    "fish-audio-s2": {"label": "Fish Audio — S2.1 Pro", "configured": bool(settings.fish_api_key)},
    "soniox-tts": {"label": "Soniox — TTS", "configured": bool(settings.soniox_api_key)},
}
for _pid, _meta in CATALOG.items():
    _meta["configured"] = _meta["configured"] and _pid in _HAS_ADAPTER
    _meta["streaming"] = _pid in _SUPPORTS_STREAMING


def list_providers() -> list[dict]:
    return [{"id": pid, **meta} for pid, meta in CATALOG.items()]
