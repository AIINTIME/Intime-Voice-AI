from fastapi import Depends, APIRouter, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db

from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.schemas.provider import STTTranscribeResponse
from app.services.speech_text import get_stt_provider
from app.services.tenancy import Context, get_context, require_page

# Agent Studio page: these call paid providers on the key the platform stored for the company's model, so they need a login and the page.
router = APIRouter(prefix="/api/stt", tags=["stt"], dependencies=[Depends(require_page("agent_studio.agents"))])


@router.post("/transcribe", response_model=STTTranscribeResponse)
async def transcribe(
    provider_id: str = Form(...),
    language: str | None = Form(default=None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    ctx: Context = Depends(get_context),
):
    """Real replacement for the fake recording player/transcript in the Call Detail Drawer —
    upload a real audio clip, get a real transcript back from the selected STT provider. The model must be allocated to the signed-in
    company; the key is the one stored for it (never the server's own)."""
    try:
        provider = get_stt_provider(db, ctx.tenant_id, provider_id)
    except ProviderUnknown as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ProviderNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    audio_bytes = await file.read()
    transcript = provider.transcribe(audio_bytes, file.content_type or "audio/wav", language)
    return STTTranscribeResponse(transcript=transcript)
