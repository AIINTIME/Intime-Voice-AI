from app.schemas.base import CamelModel


class ProviderInfo(CamelModel):
    id: str
    label: str
    configured: bool
    # True only for a provider whose transcribe_stream()/synthesize_stream() is a genuine
    # realtime implementation (e.g. Inworld STT's WebSocket), not just the base class's default
    # fallback (buffer everything, then one blocking call under the hood). Absent/False for
    # LLM and TTS entries today — TTS already streams uniformly for every current provider, and
    # LLM streaming isn't a per-provider capability distinction here.
    streaming: bool = False
    # False only for an STT provider with no livekit-plugins-* package at all (e.g. Smallest AI's
    # "pulse") — an agent on realtime_engine="livekit" can never use it. True (the default) for
    # every LLM/TTS entry and every other STT provider today.
    livekit_compatible: bool = True


class ProviderCatalogResponse(CamelModel):
    llm: list[ProviderInfo]
    stt: list[ProviderInfo]
    tts: list[ProviderInfo]


class AllocatedModel(CamelModel):
    # LLM: the model's id in the Super Admin's registry. STT and TTS: the version code (the text an agent saves).
    id: str
    label: str
    # False = shown greyed out in the picker, with `reason` (no stored key, or not supported by this application yet).
    configured: bool
    reason: str | None = None


class AllocatedProvider(CamelModel):
    id: str
    name: str
    models: list[AllocatedModel]


class AllocatedCatalogResponse(CamelModel):
    llm: list[AllocatedProvider]
    stt: list[AllocatedProvider]
    tts: list[AllocatedProvider]


class VoiceInfo(CamelModel):
    id: str
    name: str
    language: str | None = None
    gender: str | None = None


class VoiceListResponse(CamelModel):
    voices: list[VoiceInfo]


class ChatMessageIn(CamelModel):
    role: str
    content: str


class LLMGenerateRequest(CamelModel):
    provider_id: str
    system_prompt: str = ""
    messages: list[ChatMessageIn] = []
    temperature: float = 0.3
    max_tokens: int = 512


class LLMGenerateResponse(CamelModel):
    reply: str


class STTTranscribeResponse(CamelModel):
    transcript: str
