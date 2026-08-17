from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.tts.registry import get_tts_provider
from app.schemas.base import CamelModel

router = APIRouter(prefix="/api/tts", tags=["tts"])


class TTSSynthesizeRequest(CamelModel):
    provider_id: str
    text: str
    voice: str | None = None


@router.post("/synthesize")
def synthesize(payload: TTSSynthesizeRequest):
    """Real replacement for the TTS tab's fake 'Playing...' sample button — returns actual
    audio bytes from the selected provider for the frontend to play."""
    try:
        provider = get_tts_provider(payload.provider_id)
    except ProviderUnknown as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ProviderNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    audio_bytes, content_type = provider.synthesize(payload.text, payload.voice)
    return Response(content=audio_bytes, media_type=content_type)
