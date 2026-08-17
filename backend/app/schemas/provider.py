from app.schemas.base import CamelModel


class ProviderInfo(CamelModel):
    id: str
    label: str
    configured: bool


class ProviderCatalogResponse(CamelModel):
    llm: list[ProviderInfo]
    stt: list[ProviderInfo]
    tts: list[ProviderInfo]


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
