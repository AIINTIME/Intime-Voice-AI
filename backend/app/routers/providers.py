from fastapi import APIRouter

from app.providers.llm.registry import list_providers as list_llm_providers
from app.providers.stt.registry import list_providers as list_stt_providers
from app.providers.tts.registry import list_providers as list_tts_providers
from app.schemas.provider import ProviderCatalogResponse

router = APIRouter(prefix="/api/providers", tags=["providers"])


@router.get("", response_model=ProviderCatalogResponse)
def get_provider_catalog():
    """Tells the frontend's LLM/STT/TTS dropdowns which options are actually wired up
    (have an API key) vs. which should render disabled/"not configured"."""
    return ProviderCatalogResponse(
        llm=list_llm_providers(),
        stt=list_stt_providers(),
        tts=list_tts_providers(),
    )
