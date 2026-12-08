import logging

from fastapi import Depends, APIRouter, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db

from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.llm.registry import list_providers as list_llm_providers
from app.providers.stt.registry import list_providers as list_stt_providers
from app.providers.tts.registry import list_providers as list_tts_providers
from app.schemas.provider import AllocatedCatalogResponse, ProviderCatalogResponse, VoiceListResponse
from app.services.agent_model_options import list_allocated
from app.services.speech_text import get_tts_provider
from app.services.tenancy import Context, get_context, require_page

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


@router.get("/allocated", response_model=AllocatedCatalogResponse)
def get_allocated_catalog(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """The LLM, STT and TTS models the platform allocated to the signed-in company, grouped by provider, for the Provider then
    Model pickers. The company comes from the login, never from the request. No key is ever selected or returned; a provider
    without a stored key is listed with configured=false. Reading stays open at View, like GET /api/providers."""
    return AllocatedCatalogResponse(**list_allocated(db, ctx.tenant_id))


@router.get("/tts/{provider_id}/voices", response_model=VoiceListResponse)
def get_tts_voices(provider_id: str, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Backs the voice picker in the TTS tab — most vendors have a real, sizeable voice catalog
    (ElevenLabs, Cartesia, Inworld, Google, Soniox live-fetched; Deepgram/Sarvam/OpenAI use a
    fixed curated list, since those vendors have no dynamic "list voices" API). The live fetch uses the key the platform stored for the
    company's model (never the server's own). An empty list
    means the provider has no selectable voices — the UI should hide the picker and fall back to
    that provider's single built-in default voice."""
    try:
        provider = get_tts_provider(db, ctx.tenant_id, provider_id)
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
