import logging

from fastapi import Depends, APIRouter, HTTPException

from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.registry import list_providers as list_llm_providers
from app.providers.stt.registry import list_providers as list_stt_providers
from app.providers.tts.registry import get_tts_provider, list_providers as list_tts_providers
from app.schemas.provider import ProviderCatalogResponse, VoiceListResponse
from app.services.tenancy import require_page

logger = logging.getLogger("providers")

# Agent Studio page: these call paid providers on the platform's keys, so they need a login and the page.
router = APIRouter(prefix="/api/providers", tags=["providers"], dependencies=[Depends(require_page("agent_studio.agents"))])


@router.get("", response_model=ProviderCatalogResponse)
def get_provider_catalog():
    """Tells the frontend's LLM/STT/TTS dropdowns which options are actually wired up
    (have an API key) vs. which should render disabled/"not configured"."""
    return ProviderCatalogResponse(
        llm=list_llm_providers(),
        stt=list_stt_providers(),
        tts=list_tts_providers(),
    )


@router.get("/tts/{provider_id}/voices", response_model=VoiceListResponse)
def get_tts_voices(provider_id: str):
    """Backs the voice picker in the TTS tab — most vendors have a real, sizeable voice catalog
    (ElevenLabs, Cartesia, Inworld, Google, Soniox live-fetched; Deepgram/Sarvam/OpenAI use a
    fixed curated list, since those vendors have no dynamic "list voices" API). An empty list
    means the provider has no selectable voices — the UI should hide the picker and fall back to
    that provider's single built-in default voice."""
    try:
        provider = get_tts_provider(provider_id)
    except ProviderUnknown as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ProviderNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    try:
        voices = provider.list_voices()
    except Exception as e:
        logger.exception("Failed to fetch voice list for provider %s", provider_id)
        raise HTTPException(status_code=502, detail=f"Couldn't fetch voices from {provider_id}: {e}") from e

    return VoiceListResponse(voices=voices)
