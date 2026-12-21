"""Links the Super Admin's model rows to this application's provider ids (the ids an agent stores).

An agent stores ids such as "gemini-2.5-flash", "sarvam-saaras-v3" or "elevenlabs-v3" (see app/providers/*/registry.py).
The Super Admin stores `model_code` values such as "gemini-2.5-flash", "saaras:v3" or "eleven_v3_conversational". This file is
the ONE place that joins the two. A row with no entry here maps to None. Settings > Model & AI Preferences (display only) still
lists it under fallback_id() and logs it, so a model the Super Admin adds shows at once; an agent cannot run it until mapped.

To support a new model: add the adapter in app/providers/<kind>/, add its id to that registry, then add one line here.
"""

import logging

logger = logging.getLogger("ai_id_map")

# ---------------------------------------------------------------- LLM: by model_code
# Six of the Super Admin codes are already this application's ids. The two gpt-oss models are served by Groq, whose real model
# names are "openai/gpt-oss-120b" and "openai/gpt-oss-20b", while this application calls them "groq-gpt-oss-*".
# OpenAI's real names are "gpt-4o" and "gpt-4o-mini". The "openai-" spellings are what the registry held before it was corrected;
# both are kept so the screen lists the row either way (llm_resolver.vendor_model_name fixes the name sent to OpenAI).
_LLM_BY_CODE = {
    "gpt-4o": "openai-gpt-4o",
    "gpt-4o-mini": "openai-gpt-4o-mini",
    "openai-gpt-4o": "openai-gpt-4o",
    "openai-gpt-4o-mini": "openai-gpt-4o-mini",
    "gemini-2.5-flash": "gemini-2.5-flash",
    "claude-sonnet-5": "claude-sonnet-5",
    "claude-haiku-4-5": "claude-haiku-4-5",
    "claude-opus-5": "claude-opus-5",
    "openai/gpt-oss-120b": "groq-gpt-oss-120b",
    "openai/gpt-oss-20b": "groq-gpt-oss-20b",
}

# ---------------------------------------------------------------- STT and TTS: by (provider name, model_code)
# The Super Admin names a provider by its display name ("Sarvam"), not a code. Compared in lower case.
_STT_BY_MODEL = {
    ("sarvam", "saaras:v3"): "sarvam-saaras-v3",
    ("deepgram", "nova-3"): "deepgram-nova-3",
    ("cartesia", "ink-whisper"): "cartesia-ink-whisper",
    ("cartesia", "ink-2"): "cartesia-ink-2",
    ("smallest ai", "pulse"): "smallest-pulse",
    ("openai", "gpt-4o-transcribe"): "openai-gpt-4o-transcribe",
    ("openai", "gpt-4o-mini-transcribe"): "openai-mini-transcribe",
    ("openai", "gpt-transcribe"): "openai-gpt-transcribe",
    ("openai", "whisper-1"): "openai-whisper-1",
}

# A provider the Super Admin has registered but given no model yet ("no model provided"): the provider's single model here.
NO_MODEL = "no model provided"
_STT_NO_MODEL = {
    "elevenlabs": "elevenlabs-scribe",
    "inworld": "inworld-stt-1",
    "soniox": "soniox-realtime",
}

_TTS_BY_MODEL = {
    ("openai", "tts-1"): "openai-tts",
    ("openai", "tts-1-hd"): "openai-tts-hd",
    ("openai", "gpt-4o-mini-tts"): "openai-gpt-4o-mini-tts",
    ("elevenlabs", "eleven_flash_v2_5"): "elevenlabs",  # the "elevenlabs" id runs eleven_flash_v2_5 (app/providers/tts/models.py)
    ("elevenlabs", "eleven_v3_conversational"): "elevenlabs-v3",
    ("elevenlabs", "eleven_v4_turbo"): "elevenlabs-v4",
    ("cartesia", "sonic-3.6"): "cartesia-sonic",
    ("inworld", "inworld-tts-1.5-max"): "inworld-tts-1",
    ("inworld", "inworld-tts-2"): "inworld-tts-2",
    ("deepgram", "aura-2-thalia-en"): "deepgram-aura",
    ("sarvam", "bulbul:v3"): "sarvam-bulbul",
    ("sarvam", "bulbul:v4-flash"): "sarvam-bulbul-v4",
    ("soniox", "tts-rt-v2"): "soniox-tts",
}


def _key(provider_name: str, model_code: str) -> tuple[str, str]:
    return (provider_name.strip().lower(), model_code.strip().lower())


def map_llm(model_code: str) -> str | None:
    return _LLM_BY_CODE.get(model_code.strip().lower())


def map_stt(provider_name: str, model_code: str) -> str | None:
    key = _key(provider_name, model_code)
    if key[1] == NO_MODEL:
        return _STT_NO_MODEL.get(key[0])
    return _STT_BY_MODEL.get(key)


def map_tts(provider_name: str, model_code: str) -> str | None:
    return _TTS_BY_MODEL.get(_key(provider_name, model_code))


def is_placeholder(model_code: str) -> bool:
    """True for a Super Admin row that stands for the provider itself, so the provider name alone is its label."""
    return model_code.strip().lower() == NO_MODEL


def fallback_id(provider_name: str, model_code: str) -> str:
    """A stable id for a row with no mapping. Never an agent id: it only keeps list items distinct."""
    provider, code = _key(provider_name, model_code)
    return f"{provider}:{code}"


def log_unmapped(kind: str, provider_name: str, model_code: str) -> None:
    logger.warning("ai_preferences: %s model %r of provider %r has no entry in ai_id_map.py; listed, but an agent cannot use it until it is mapped", kind, model_code, provider_name)
