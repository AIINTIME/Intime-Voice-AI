from fastapi import Depends, APIRouter, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.livekit.tts_normalizer import normalize_text
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.schemas.base import CamelModel
from app.services.speech_text import get_tts_provider
from app.services.tenancy import Context, get_context, require_page

# Agent Studio page: these call paid providers on the key the platform stored for the company's model, so they need a login and the page.
router = APIRouter(prefix="/api/tts", tags=["tts"], dependencies=[Depends(require_page("agent_studio.agents"))])


class TTSSynthesizeRequest(CamelModel):
    provider_id: str
    text: str
    voice: str | None = None


@router.post("/synthesize")
def synthesize(payload: TTSSynthesizeRequest, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Real replacement for the TTS tab's fake 'Playing...' sample button — returns actual
    audio bytes from the selected provider for the frontend to play. The model must be allocated to the signed-in company; the key is
    the one stored for it (never the server's own)."""
    try:
        provider = get_tts_provider(db, ctx.tenant_id, payload.provider_id)
    except ProviderUnknown as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ProviderNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    # Same text clean-up the live call applies (numbers, currency, abbreviations), so the preview
    # sounds like the call. Fails open: returns the original text on any error.
    text = normalize_text(payload.text) if settings.tts_normalize_enabled else payload.text
    audio_bytes, content_type = provider.synthesize(text, payload.voice)
    return Response(content=audio_bytes, media_type=content_type)
