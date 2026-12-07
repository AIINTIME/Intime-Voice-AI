from fastapi import Depends, APIRouter, File, Form, HTTPException, UploadFile

from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.providers.stt.registry import get_stt_provider
from app.schemas.provider import STTTranscribeResponse
from app.services.tenancy import require_page

# Agent Studio page: these call paid providers on the platform's keys, so they need a login and the page.
router = APIRouter(prefix="/api/stt", tags=["stt"], dependencies=[Depends(require_page("agent_studio.agents"))])


@router.post("/transcribe", response_model=STTTranscribeResponse)
async def transcribe(
    provider_id: str = Form(...),
    language: str | None = Form(default=None),
    file: UploadFile = File(...),
):
    """Real replacement for the fake recording player/transcript in the Call Detail Drawer —
    upload a real audio clip, get a real transcript back from the selected STT provider."""
    try:
        provider = get_stt_provider(provider_id)
    except ProviderUnknown as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ProviderNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    audio_bytes = await file.read()
    transcript = provider.transcribe(audio_bytes, file.content_type or "audio/wav", language)
    return STTTranscribeResponse(transcript=transcript)
