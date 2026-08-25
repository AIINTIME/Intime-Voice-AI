import asyncio
import base64
import logging
import time
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response
from openai import OpenAI

from app.config import settings
from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.schemas.telephony import PlaceCallRequest, PlaceCallResponse
from app.services import conversation_turn, vad, vobiz
from app.services.call_session import CallSession

logger = logging.getLogger("telephony")

router = APIRouter(prefix="/api/telephony/vobiz", tags=["telephony"])

GREETING_TEXT = "Hello, this is a live test from the Intime Voice AI platform. The call pipeline is working."

# Safety-net ceiling on how long greeting_in_progress can stay set without Vobiz's playedStream
# confirmation arriving. Without this, a missing/delayed playedStream event leaves a call unable
# to hear anything for its entire remaining duration (every inbound frame gets silently dropped
# while greeting_in_progress is True — see the "media" handler below). Deliberately generous so it
# never fires during a legitimately long multi-sentence/multilingual greeting — a starting guess,
# not yet tuned against real call data.
GREETING_TIMEOUT_S = 20.0


def _require_telephony_configured() -> None:
    if not settings.public_base_url:
        raise HTTPException(
            status_code=400,
            detail="PUBLIC_BASE_URL is not set — Vobiz needs a real HTTPS URL to call back into "
            "for answer_url (e.g. an ngrok tunnel). localhost will not work.",
        )
    if not settings.vobiz_caller_id:
        raise HTTPException(status_code=400, detail="VOBIZ_CALLER_ID (the 'from' number) is not set.")


def _create_call_row(agent_id: uuid.UUID | None, contact_id: uuid.UUID | None) -> uuid.UUID:
    """Creates the Call row up front so its id can be embedded in answer_url/stream_url —
    the WebSocket handler needs a way to know which Agent is on this call before Vobiz ever
    connects back to us."""
    db = SessionLocal()
    try:
        call = Call(
            contact_id=contact_id,
            agent_id=agent_id,
            direction="outbound",
            started_at=datetime.now(timezone.utc),
            disposition="in_progress",
        )
        db.add(call)
        db.commit()
        db.refresh(call)
        return call.id
    finally:
        db.close()


@router.post("/call", response_model=PlaceCallResponse)
def trigger_outbound_call(payload: PlaceCallRequest):
    """Places a real outbound call via Vobiz's REST API. Creates the Call row first so its id
    can be embedded in the answer/stream URLs — that's how the WebSocket handler later knows
    which Agent (if any) is attached to this specific call."""
    _require_telephony_configured()

    agent_id = uuid.UUID(payload.agent_id) if payload.agent_id else None
    call_id = _create_call_row(agent_id=agent_id, contact_id=None)

    answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call_id}"
    try:
        result = vobiz.place_call(to=payload.to, from_=settings.vobiz_caller_id, answer_url=answer_url)
    except vobiz.VobizNotConfigured as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return PlaceCallResponse(**result)


@router.post("/answer/{call_id}")
async def answer_webhook(call_id: uuid.UUID, request: Request):
    """Vobiz POSTs here once the call connects. We respond with Voice XML telling it to fork
    the call's audio to our WebSocket, carrying call_id through so the stream handler can look
    up which Agent (and its prompt/voice/LLM/STT config) is on this call."""
    form = await request.form()
    logger.info("Vobiz answer_url hit for call %s: %s", call_id, dict(form))

    ws_scheme = "wss" if settings.public_base_url and settings.public_base_url.startswith("https") else "ws"
    ws_host = (settings.public_base_url or "").split("://", 1)[-1]
    # Keep this path exactly as it was pre-call-id-routing (/stream, no path segment) — the
    # Webyne deployment's reverse proxy (external, not managed in this repo) has WebSocket
    # upgrade handling wired to this exact path. Adding a path segment made it fall through to
    # plain HTTP proxying instead (confirmed via backend logs: the WS handshake arrived as a
    # bare "GET ... 404", meaning the Upgrade/Connection headers never reached us). A query
    # string doesn't change the path, so call_id rides along without touching proxy routing.
    stream_url = f"{ws_scheme}://{ws_host}/api/telephony/vobiz/stream?call_id={call_id}"

    # 16kHz over 8kHz — Vobiz supports both for inbound; 16kHz gives STT meaningfully more
    # signal to work with. (48kHz/stereo/Opus, sometimes suggested, is not an option here —
    # phone calls are physically narrowband; Vobiz's Stream only ever accepts 8000/16000Hz
    # audio/x-l16 or 8000Hz audio/x-mulaw, confirmed against their docs.)
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Stream bidirectional="true" contentType="audio/x-l16;rate=16000" keepCallAlive="true">{stream_url}</Stream>
</Response>"""
    return Response(content=xml, media_type="application/xml")


def _load_call_and_agent(call_id: uuid.UUID) -> tuple[Call | None, Agent | None, Contact | None]:
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if not call:
            return None, None, None
        agent = db.get(Agent, call.agent_id) if call.agent_id else None
        contact = db.get(Contact, call.contact_id) if call.contact_id else None
        # Detach from the session so attribute access still works after db.close() below —
        # all three rows are read-only for the life of this WebSocket connection.
        db.expunge_all()
        return call, agent, contact
    finally:
        db.close()


def _fallback_greeting_pcm(text: str) -> bytes | None:
    """Used only when a call has no Agent attached (agent_id was never set) — no per-agent TTS
    config exists to pick a provider from, so this is the same raw-OpenAI path the original
    proof-of-concept stub used."""
    if not settings.openai_api_key:
        logger.warning("No agent and no OPENAI_API_KEY — cannot even play a fallback greeting")
        return None
    client = OpenAI(api_key=settings.openai_api_key)
    response = client.audio.speech.create(model="tts-1", voice="alloy", input=text, response_format="pcm")
    return response.content


@router.websocket("/stream")
async def audio_stream(websocket: WebSocket):
    """Real-time audio bridge for a live call. Plays the agent's configured welcome message
    (or a fallback if no agent is attached), then runs a real turn-by-turn STT -> Knowledge
    Base -> LLM -> TTS conversation loop for every caller utterance, with barge-in support.

    call_id arrives as a query param (?call_id=...), not a path segment — see the comment in
    answer_webhook for why: a path segment here broke the deployment's reverse-proxy WebSocket
    routing."""
    await websocket.accept()

    call_id_raw = websocket.query_params.get("call_id")
    try:
        call_id = uuid.UUID(call_id_raw) if call_id_raw else None
    except ValueError:
        call_id = None
    if call_id is None:
        logger.error("Stream connected with missing/invalid call_id=%r — closing", call_id_raw)
        await websocket.close()
        return

    session: CallSession | None = None
    try:
        call, agent, contact = await asyncio.to_thread(_load_call_and_agent, call_id)
        if not call:
            logger.error("Stream connected for unknown call_id=%s — closing", call_id)
            await websocket.close()
            return
        if not agent:
            logger.warning("Call %s has no agent attached — playing fallback greeting only, no conversation loop", call_id)

        session = CallSession(
            call_id=call_id,
            agent=agent,
            contact_name=contact.name if contact else None,
            contact_phone=contact.phone if contact else None,
        )

        while True:
            message = await websocket.receive_json()
            event = message.get("event")

            if event == "start":
                start_info = message["start"]
                session.stream_id = start_info["streamId"]
                media_format = start_info.get("mediaFormat") or {}
                if "sampleRate" not in media_format:
                    logger.warning(
                        "Call %s: Vobiz start event had no mediaFormat.sampleRate, defaulting to 8000 — "
                        "verify this matches the actual stream rate or STT input will be corrupted",
                        call_id,
                    )
                session.inbound_sample_rate = media_format.get("sampleRate", 8000)
                logger.info("Stream started for call %s: %s", call_id, start_info)

                greeting_text: str | None = None
                if agent and agent.welcome_message:
                    # An explicitly-set welcome_message is a deliberate static override —
                    # respected as-is, no LLM call needed.
                    greeting_text = agent.welcome_message
                elif agent and agent.system_prompt:
                    # No static welcome_message, but a real system_prompt exists — ask the LLM
                    # to produce the actual opening line it specifies (exact scripted wording,
                    # language selection, etc.) instead of a generic sentence unrelated to the
                    # agent's actual purpose.
                    greeting_text, llm_provider = await asyncio.to_thread(
                        conversation_turn.generate_opening_line, agent, session.contact_name, session.contact_phone
                    )
                    if llm_provider:
                        session.last_llm_provider = llm_provider
                greeting_text = greeting_text or GREETING_TEXT

                if agent:
                    audio_bytes, tts_provider = await asyncio.to_thread(
                        conversation_turn.synthesize_speech, agent, greeting_text
                    )
                    session.last_tts_provider = tts_provider
                else:
                    audio_bytes = await asyncio.to_thread(_fallback_greeting_pcm, greeting_text)

                if audio_bytes:
                    session.is_agent_speaking = True
                    session.greeting_in_progress = True
                    session.greeting_started_at = time.monotonic()
                    # Discard anything that may have already accumulated in the brief window
                    # between call-connect and the greeting being ready (e.g. a reflexive
                    # "hello?" the instant the customer picked up) — the greeting always plays
                    # from a clean slate and nothing said before/during it carries into turn 1.
                    session.audio_buffer = bytearray()
                    session.utterance_started = False
                    session.first_speech_ts = None
                    session.last_speech_ts = None
                    session.speech_segment_count = 0
                    session.prev_frame_was_speech = False
                    session.last_agent_audio_sent_at = time.monotonic()
                    await conversation_turn.play_pcm(
                        websocket, session.stream_id, audio_bytes, conversation_turn.TTS_PCM_SAMPLE_RATE
                    )
                    session.history.append({"role": "assistant", "content": greeting_text})
                    session.transcript_log.append(
                        {"role": "assistant", "content": greeting_text, "ts": conversation_turn.now_iso()}
                    )
                else:
                    logger.warning("Call %s: no greeting audio produced (TTS unavailable)", call_id)

            elif event == "media":
                if not agent:
                    continue  # no agent attached — nothing to do with inbound audio

                frame_bytes = base64.b64decode(message["media"]["payload"])
                now = time.monotonic()

                if (
                    session.greeting_in_progress
                    and session.greeting_started_at is not None
                    and now - session.greeting_started_at > GREETING_TIMEOUT_S
                ):
                    logger.warning(
                        "Call %s: greeting_in_progress still set %.1fs after the greeting started — "
                        "Vobiz's playedStream confirmation is missing or badly delayed; clearing it "
                        "so listening can resume instead of staying silent for the rest of the call",
                        call_id, now - session.greeting_started_at,
                    )
                    session.greeting_in_progress = False
                    session.is_agent_speaking = False

                speech = vad.is_speech(frame_bytes, session.inbound_sample_rate)

                if session.is_agent_speaking:
                    if session.greeting_in_progress:
                        # Protected window — the greeting must always finish, no matter how
                        # loud or sustained the customer's speech is. Whatever they said during
                        # the greeting was already discarded when it started (see the "start"
                        # handler) and stays discarded; normal listening + barge-in resume once
                        # playedStream ends this window (or the timeout above forces it).
                        continue
                    # Echo-suppression guard: ignore inbound "speech" for a short window right
                    # after we last sent the agent's own audio out — there's no acoustic echo
                    # cancellation on this media path, so the agent's own voice can otherwise
                    # bleed back up the line and false-trigger barge-in on itself.
                    in_echo_window = (
                        session.last_agent_audio_sent_at is not None
                        and (now - session.last_agent_audio_sent_at) < vad.ECHO_SUPPRESSION_MS / 1000
                    )
                    if speech and not in_echo_window:
                        if session.barge_speech_start_ts is None:
                            session.barge_speech_start_ts = now
                        sustain_s = vad.barge_in_sustain_ms(agent.barge_in_sensitivity or 50) / 1000
                        if now - session.barge_speech_start_ts >= sustain_s:
                            await websocket.send_json({"event": "clearAudio", "streamId": session.stream_id})
                            session.is_agent_speaking = False
                            session.barge_speech_start_ts = None
                            # Real full-duplex interrupt: stop the in-flight turn's LLM/TTS
                            # generation and any further outbound audio immediately, not just
                            # ask Vobiz to stop playing what was already sent.
                            if session.current_turn_task is not None and not session.current_turn_task.done():
                                session.current_turn_task.cancel()
                            session.audio_buffer = bytearray(frame_bytes)
                            session.utterance_started = True
                            session.first_speech_ts = now
                            session.last_speech_ts = now
                            session.speech_segment_count = 0
                            session.prev_frame_was_speech = True
                    else:
                        session.barge_speech_start_ts = None
                    continue

                if speech:
                    if not session.prev_frame_was_speech and session.utterance_started:
                        session.speech_segment_count += 1
                    session.utterance_started = True
                    session.last_speech_ts = now
                    if session.first_speech_ts is None:
                        session.first_speech_ts = now
                session.prev_frame_was_speech = speech
                session.audio_buffer.extend(frame_bytes)

                if agent.endpointing_mode == "dynamic":
                    speech_duration_s = (
                        (session.last_speech_ts - session.first_speech_ts)
                        if session.first_speech_ts is not None and session.last_speech_ts is not None
                        else 0.0
                    )
                    endpointing_ms = vad.dynamic_endpointing_ms(
                        agent.endpointing_min_ms or 500, agent.endpointing_max_ms or 3000, speech_duration_s
                    )
                    if agent.wait_for_more_input and session.speech_segment_count >= 2:
                        # Looks like digit-by-digit / word-by-word dictation (multiple short
                        # speech bursts already seen this utterance) — give the full runway
                        # instead of cutting them off between words.
                        endpointing_ms = agent.endpointing_max_ms or 3000
                    endpointing_s = endpointing_ms / 1000
                else:
                    endpointing_s = (agent.endpointing_timeout_ms or 700) / 1000

                if (
                    not session.turn_in_flight
                    and session.utterance_started
                    and session.last_speech_ts is not None
                    and (now - session.last_speech_ts) >= endpointing_s
                    and session.first_speech_ts is not None
                    and (session.last_speech_ts - session.first_speech_ts) >= vad.MIN_SPEECH_SECONDS
                ):
                    utterance = bytes(session.audio_buffer)
                    session.audio_buffer = bytearray()
                    session.utterance_started = False
                    session.first_speech_ts = None
                    session.last_speech_ts = None
                    session.speech_segment_count = 0
                    session.prev_frame_was_speech = False
                    asyncio.create_task(conversation_turn.handle_turn(session, websocket, utterance))

            elif event == "playedStream":
                session.is_agent_speaking = False
                session.greeting_in_progress = False
                logger.info("Stream event: %s (call %s)", event, call_id)

            elif event == "clearedAudio":
                logger.info("Stream event: %s (call %s)", event, call_id)

            else:
                # No event handled here before now — an unrecognized event name from Vobiz was
                # previously just silently dropped, indistinguishable from nothing happening at
                # all. Logging it is what let a real "no response after greeting" incident
                # actually be diagnosed instead of guessed at.
                logger.warning(
                    "Call %s: unrecognized Vobiz stream event %r — message: %s",
                    call_id, event, str(message)[:500],
                )

    except WebSocketDisconnect:
        logger.info("Stream %s (call %s) disconnected", session.stream_id if session else None, call_id)
    except Exception:
        # Wraps the DB lookup too now (not just the event loop) — a failure there used to be
        # invisible to this exact log line, which cost real debugging time on a prior incident.
        logger.exception("Stream (call %s) crashed", call_id)
        raise
    finally:
        if session is not None:
            await asyncio.to_thread(conversation_turn.finalize_call, call_id, session)
