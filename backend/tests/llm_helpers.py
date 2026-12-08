"""A ResolvedLLM for tests, named by the old hardcoded ids the tests were written with. The model name, provider and endpoint are the ones
the Super Admin's registry holds for that model once its model_code is the vendor's own name. The key is a fake: no test uses a real one."""

from app.services.llm_resolver import ResolvedLLM

GROQ_URL = "https://api.groq.com/openai/v1"
OPENROUTER_URL = "https://openrouter.ai/api/v1"
DEEPSEEK_URL = "https://api.deepseek.com"
DEEPSEEK_ANTHROPIC_URL = "https://api.deepseek.com/anthropic"
FAKE_KEY = "test-key-not-real"

# old id -> (provider_code, model_code, base_url)
_MODELS = {
    "openai-gpt-4o": ("openai", "gpt-4o", "https://api.openai.com/v1"),
    "openai-gpt-4o-mini": ("openai", "gpt-4o-mini", "https://api.openai.com/v1"),
    "gemini-2.5-flash": ("google", "gemini-flash-latest", None),
    "claude-sonnet-5": ("anthropic", "claude-sonnet-5", "https://api.anthropic.com"),
    "claude-haiku-4-5": ("anthropic", "claude-haiku-4-5-20251001", "https://api.anthropic.com"),
    "claude-opus-5": ("anthropic", "claude-opus-5", "https://api.anthropic.com"),
    "groq-gpt-oss-120b": ("groq", "openai/gpt-oss-120b", GROQ_URL),
    "groq-gpt-oss-20b": ("groq", "openai/gpt-oss-20b", GROQ_URL),
    "openrouter": ("openrouter", "openai/gpt-4o-mini", OPENROUTER_URL),
    "deepseek-chat": ("deepseek", "deepseek-chat", DEEPSEEK_URL),  # the OpenAI-style endpoint
    "deepseek-chat-anthropic": ("deepseek", "deepseek-chat", DEEPSEEK_ANTHROPIC_URL),  # the Anthropic-style endpoint
    "deepseek-no-url": ("deepseek", "deepseek-chat", None),
}


def R(name: str, key: str = FAKE_KEY) -> ResolvedLLM:
    provider_code, model_code, base_url = _MODELS[name]
    return ResolvedLLM(model_id=f"id-of-{name}", provider_code=provider_code, model_code=model_code, base_url=base_url, api_key=key)


# ---- STT and TTS: a ResolvedSpeech for tests, named by the version code agents save. The model name is the vendor's own, as the Super Admin's
# registry holds it. The key is a fake.
from app.services.speech_resolver import ResolvedSpeech  # noqa: E402

SPEECH_KEY = "test-key"
_SPEECH_MODELS = {
    ("stt", "sarvam-saaras-v3"): "saaras:v3",
    ("stt", "openai-gpt-4o-transcribe"): "gpt-4o-transcribe",
    ("stt", "openai-mini-transcribe"): "gpt-4o-mini-transcribe",
    ("stt", "openai-gpt-transcribe"): "gpt-transcribe",
    ("stt", "openai-whisper-1"): "whisper-1",
    ("stt", "deepgram-nova-3"): "nova-3",
    ("stt", "cartesia-ink-whisper"): "ink-whisper",
    ("stt", "cartesia-ink-2"): "ink-2",
    ("stt", "smallest-pulse"): "pulse",
    ("tts", "openai-tts"): "tts-1",
    ("tts", "openai-gpt-4o-mini-tts"): "gpt-4o-mini-tts",
    ("tts", "openai-tts-hd"): "tts-1-hd",
    ("tts", "elevenlabs"): "eleven_flash_v2_5",
    ("tts", "elevenlabs-v3"): "eleven_v3_conversational",
    ("tts", "elevenlabs-v4"): "eleven_v4_turbo",
    ("tts", "cartesia-sonic"): "sonic-3.6",
    ("tts", "inworld-tts-1"): "inworld-tts-1.5-max",
    ("tts", "inworld-tts-2"): "inworld-tts-2",
    ("tts", "deepgram-aura"): "aura-2-thalia-en",
    ("tts", "sarvam-bulbul"): "bulbul:v3",
    ("tts", "sarvam-bulbul-v4"): "bulbul:v4-flash",
    ("tts", "fish-audio-s2"): "s2.1-pro",
    ("tts", "soniox-tts"): "tts-rt-v2",
}


def SP(kind: str, version_code: str, key: str = SPEECH_KEY, model: str | None = "default") -> ResolvedSpeech:
    """`model="default"` takes the vendor name above (None when the version has none: the plugin takes no model name)."""
    name = _SPEECH_MODELS.get((kind, version_code)) if model == "default" else model
    return ResolvedSpeech(kind=kind, version_code=version_code, model_code=name, api_key=key)


def tts_adapter(version_code: str, key: str = SPEECH_KEY):
    from app.services.speech_text import build_tts_provider

    return build_tts_provider(SP("tts", version_code, key))
