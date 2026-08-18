import base64
import logging

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response
from openai import OpenAI

from app.config import settings
from app.schemas.telephony import PlaceCallRequest, PlaceCallResponse
from app.services import vobiz

logger = logging.getLogger("telephony")

router = APIRouter(prefix="/api/telephony/vobiz", tags=["telephony"])

GREETING_TEXT = "Hello, this is a live test from the Intime Voice AI platform. The call pipeline is working."


@router.post("/call", response_model=PlaceCallResponse)
def trigger_outbound_call(payload: PlaceCallRequest):
    """Places a real outbound call via Vobiz's REST API — the documented integration path,
    replacing the earlier raw-SIP spike scripts (backend/scripts/sip_*.py), which turned out
    not to be how Vobiz expects applications to originate calls."""
    if not settings.public_base_url:
        raise HTTPException(
            status_code=400,
            detail="PUBLIC_BASE_URL is not set — Vobiz needs a real HTTPS URL to call back into "
            "for answer_url (e.g. an ngrok tunnel). localhost will not work.",
        )
    if not settings.vobiz_caller_id:
        raise HTTPException(status_code=400, detail="VOBIZ_CALLER_ID (the 'from' number) is not set.")

    answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer"
    try:
        result = vobiz.place_call(to=payload.to, from_=settings.vobiz_caller_id, answer_url=answer_url)
    except vobiz.VobizNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return PlaceCallResponse(**result)


@router.post("/answer")
async def answer_webhook(request: Request):
    """Vobiz POSTs here once the call connects. We respond with Voice XML telling it to fork
    the call's audio to our WebSocket for real-time STT/LLM/TTS handling."""
    form = await request.form()
    logger.info("Vobiz answer_url hit: %s", dict(form))

    ws_scheme = "wss" if settings.public_base_url and settings.public_base_url.startswith("https") else "ws"
    ws_host = (settings.public_base_url or "").split("://", 1)[-1]
    stream_url = f"{ws_scheme}://{ws_host}/api/telephony/vobiz/stream"

    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Stream bidirectional="true" contentType="audio/x-l16;rate=8000" keepCallAlive="true">{stream_url}</Stream>
</Response>"""
    return Response(content=xml, media_type="application/xml")


@router.websocket("/stream")
async def audio_stream(websocket: WebSocket):
    """Real-time audio bridge for a live call. Phase 1 scope: plays a real TTS-generated
    greeting the moment the stream starts (proves the outbound-call + audio pipeline works
    end to end) and logs inbound caller audio. Turn-by-turn STT -> LLM -> TTS conversation is
    the next increment — this proves the pipe itself works first."""
    await websocket.accept()
    stream_id: str | None = None
    inbound_frames = 0

    try:
        while True:
            message = await websocket.receive_json()
            event = message.get("event")

            if event == "start":
                stream_id = message["start"]["streamId"]
                logger.info("Stream started: %s", message["start"])

                audio_bytes = _synthesize_pcm24(GREETING_TEXT)
                await _play_audio(websocket, stream_id, audio_bytes)

            elif event == "media":
                inbound_frames += 1
                # TODO (next increment): decode message["media"]["payload"] (base64 L16/mulaw),
                # buffer until a pause, run through app/providers/stt, feed the transcript to
                # app/providers/llm, synthesize the reply, and send it back via playAudio —
                # closing the loop into a real turn-by-turn conversation.

            elif event in ("playedStream", "clearedAudio"):
                logger.info("Stream event: %s", event)

    except WebSocketDisconnect:
        logger.info("Stream %s disconnected after %d inbound frames", stream_id, inbound_frames)
    except Exception:
        logger.exception("Stream %s crashed after %d inbound frames", stream_id, inbound_frames)
        raise


def _synthesize_pcm24(text: str) -> bytes:
    """Raw 24kHz 16-bit mono PCM — matches Vobiz's playAudio format directly, no resampling
    needed (unlike the mp3 the shared TTS adapter returns for browser playback)."""
    if not settings.openai_api_key:
        raise RuntimeError("OPENAI_API_KEY not configured")
    client = OpenAI(api_key=settings.openai_api_key)
    response = client.audio.speech.create(model="tts-1", voice="alloy", input=text, response_format="pcm")
    return response.content


async def _play_audio(websocket: WebSocket, stream_id: str, audio_bytes: bytes) -> None:
    payload = base64.b64encode(audio_bytes).decode("ascii")
    await websocket.send_json(
        {
            "event": "playAudio",
            "streamId": stream_id,
            "media": {"contentType": "audio/x-l16", "sampleRate": 24000, "payload": payload},
        }
    )
