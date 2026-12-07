from fastapi import Depends, APIRouter, HTTPException
from fastapi.responses import FileResponse
from livekit.agents.voice.background_audio import BuiltinAudioClip

from app.schemas.background_audio import CLIP_CATALOG, BackgroundAudioClipListResponse, BackgroundAudioClipOut
from app.services.tenancy import require_page

router = APIRouter(prefix="/api/background-audio", tags=["background-audio"])


# The catalog needs the Agent Studio page. The audio FILE route below is public on purpose: a browser <audio> tag cannot send
# a login token, and these are the platform's own bundled sound effects (a fixed list, nothing tenant-specific).
@router.get("/clips", response_model=BackgroundAudioClipListResponse, dependencies=[Depends(require_page("agent_studio.agents"))])
def list_clips():
    """The real, bundled clip catalog the Agent Studio Background Audio tab's dropdowns are
    populated from — no separate fixture to keep in sync with what a live call can actually play."""
    return BackgroundAudioClipListResponse(
        clips=[BackgroundAudioClipOut(name=name, **meta) for name, meta in CLIP_CATALOG.items()]
    )


@router.get("/clips/{name}")
def get_clip(name: str):
    """Streams the real bundled audio file back to the browser for the builder's "Preview" button
    — the exact same file app/livekit/agent_session.py::build_background_audio plays on a live
    call, via BuiltinAudioClip.path() (package-resource extraction, confirmed against the real
    installed livekit-agents package), not a separately hosted copy that could drift from it."""
    if name not in CLIP_CATALOG:
        raise HTTPException(status_code=404, detail="Unknown clip")
    clip = BuiltinAudioClip[name]
    return FileResponse(clip.path(), media_type="audio/ogg")
