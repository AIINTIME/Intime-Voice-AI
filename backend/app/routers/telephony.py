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
from app.services import conversation_turn, livekit_dispatch, vad, vobiz
from app.services.call_guard import reap_stale_active_call, reserve_call_slot
from app.services.call_session import CallSession, CallState, transition_state

logger = logging.getLogger("telephony")

router = APIRouter(prefix="/api/telephony/vobiz", tags=["telephony"])

GREETING_TEXT = "Hello, this is a live test from the Intime Voice AI platform. The call pipeline is working."

# Greeting/playback checkpoint timeouts live in settings.greeting_playback_timeout_s /
# settings.playback_checkpoint_timeout_s (app/config.py) — safety nets for a missing/delayed
# Vobiz playedStream confirmation, so a call can never stay silently deaf for its whole duration.


def _require_telephony_configured() -> None:
    if not settings.public_base_url:
        raise HTTPException(
            status_code=400,
            detail="PUBLIC_BASE_URL is not set — Vobiz needs a real HTTPS URL to call back into "
            "for answer_url (e.g. an ngrok tunnel). localhost will not work.",
        )
    if not settings.vobiz_caller_id:
        raise HTTPException(status_code=400, detail="VOBIZ_CALLER_ID (the 'from' number) is not set.")


def _mark_call_failed(call_id: uuid.UUID, error: str) -> None:
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if call:
            call.disposition = "failed"
            call.ended_at = datetime.now(timezone.utc)
            db.commit()
        logger.warning("[call=%s] VOBIZ_REQUEST_FAILED: %s", call_id, error)
    finally:
        db.close()


def _store_vobiz_call_uuid(call_id: uuid.UUID, vobiz_call_uuid: str | None) -> None:
    if not vobiz_call_uuid:
        return
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if call:
            call.vobiz_call_uuid = vobiz_call_uuid
            db.commit()
    finally:
        db.close()


def _reserve_and_create_call(agent_id: uuid.UUID | None) -> tuple[uuid.UUID, str]:
    """Sync DB work (advisory lock + Call row) — run off the event loop via asyncio.to_thread by
    the async route below, same as every other blocking DB/HTTP call already is in this file's
    conversation loop. Returns (call_id, realtime_engine)."""
    # Reservation + row creation happen in one session/transaction so the advisory lock (see
    # call_guard.reserve_call_slot) actually covers the gap between "capacity checked" and "row
    # committed" — doing them in two separate sessions (as before) would reopen that race window.
    db = SessionLocal()
    try:
        reap_stale_active_call(db)
        if not reserve_call_slot(db):
            raise HTTPException(status_code=409, detail="Another outbound call is currently active.")

        call = Call(
            contact_id=None,
            agent_id=agent_id,
            direction="outbound",
            started_at=datetime.now(timezone.utc),
            disposition="in_progress",
        )
        db.add(call)
        db.commit()  # also releases reserve_call_slot's advisory lock
        db.refresh(call)
        # Engine choice is read once, right here, from the same row/session used to create the
        # Call — an ad-hoc test call with no agent_id has no Agent to read from and always stays
        # on "custom", same as every agent that has never had realtime_engine touched.
        realtime_engine = db.get(Agent, agent_id).realtime_engine if agent_id else "custom"
        logger.info("[call=%s] DB_COMMITTED_BEFORE_VOBIZ engine=%s", call.id, realtime_engine)
        return call.id, realtime_engine
    finally:
        db.close()


@router.post("/call", response_model=PlaceCallResponse)
async def trigger_outbound_call(payload: PlaceCallRequest):
    """Places a real outbound call — via Vobiz's REST API for the default "custom" engine, or via
    LiveKit's SIP dispatch for an agent with realtime_engine="livekit" (see
    app/services/livekit_dispatch.py). Creates the Call row first so its id can be embedded in
    the answer/stream URLs — that's how the WebSocket handler later knows which Agent (if any) is
    attached to this specific call."""
    _require_telephony_configured()

    agent_id = uuid.UUID(payload.agent_id) if payload.agent_id else None
    call_id, realtime_engine = await asyncio.to_thread(_reserve_and_create_call, agent_id)

    if realtime_engine == "livekit":
        logger.info("[call=%s] LIVEKIT_REQUEST_SENT", call_id)
        try:
            result = await livekit_dispatch.place_call(to=payload.to, call_id=call_id)
        except livekit_dispatch.LiveKitNotConfigured as e:
            _mark_call_failed(call_id, str(e))
            raise HTTPException(status_code=400, detail=str(e)) from e
        except Exception as e:
            _mark_call_failed(call_id, str(e))
            raise HTTPException(status_code=502, detail=f"LiveKit call placement failed: {e}") from e
        _store_vobiz_call_uuid(call_id, result.get("request_uuid"))
        logger.info("[call=%s] LIVEKIT_REQUEST_ACCEPTED participant=%s", call_id, result.get("request_uuid"))
        return PlaceCallResponse(**result)

    answer_url = f"{settings.public_base_url}/api/telephony/vobiz/answer/{call_id}"
    logger.info("[call=%s] VOBIZ_REQUEST_SENT", call_id)
    try:
        result = await asyncio.to_thread(
            vobiz.place_call, to=payload.to, from_=settings.vobiz_caller_id, answer_url=answer_url
        )
    except vobiz.VobizNotConfigured as e:
        _mark_call_failed(call_id, str(e))
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        _mark_call_failed(call_id, str(e))
        raise HTTPException(status_code=502, detail=f"Vobiz call placement failed: {e}") from e

    _store_vobiz_call_uuid(call_id, result.get("request_uuid"))
    logger.info("[call=%s] VOBIZ_REQUEST_ACCEPTED vobiz_call_uuid=%s", call_id, result.get("request_uuid"))
    return PlaceCallResponse(**result)


# Confirmed empirically in production: Vobiz hits this same answer_url — not a separate
# hangup_url — even when an outbound call never actually connects (e.g. Event="Hangup",
# CallStatus="busy" the instant the callee's line is busy). Per Vobiz's own docs, these are the
# CallStatus values an outbound call can end at without ever being answered; "completed"
# deliberately excluded since that's also the normal end state of a call that DID connect.
_UNCONNECTED_CALL_STATUSES = {"busy", "failed", "no-answer", "timeout", "cancel"}


def _mark_call_unconnected(call_id: uuid.UUID, call_status: str | None, hangup_cause: str | None) -> None:
    """Without this, a busy/failed/no-answer outbound call left its Call row at
    disposition="in_progress" forever — no WebSocket ever connects to run finalize_call — which
    then wedged the single-active-call guard until the stale-call reaper eventually caught it."""
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if call and call.disposition == "in_progress":
            call.disposition = "no_answer" if call_status in ("busy", "no-answer", "timeout") else "failed"
            call.ended_at = datetime.now(timezone.utc)
            db.commit()
            logger.warning(
                "[call=%s] CALL_NEVER_CONNECTED status=%s hangup_cause=%s -> disposition=%s",
                call_id, call_status, hangup_cause, call.disposition,
            )
    finally:
        db.close()


@router.post("/answer/{call_id}")
async def answer_webhook(call_id: uuid.UUID, request: Request):
    """Vobiz POSTs here once the call connects. We respond with Voice XML telling it to fork
    the call's audio to our WebSocket, carrying call_id through so the stream handler can look
    up which Agent (and its prompt/voice/LLM/STT config) is on this call."""
    form = await request.form()
    logger.info("[call=%s] ANSWER_WEBHOOK_RECEIVED: %s", call_id, dict(form))

    call_status = form.get("CallStatus")
    if call_status in _UNCONNECTED_CALL_STATUSES:
        await asyncio.to_thread(_mark_call_unconnected, call_id, call_status, form.get("HangupCause"))
        return Response(content="<Response></Response>", media_type="application/xml")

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
    logger.info("[call=%s] WEBSOCKET_ACCEPTED", call_id)

    session: CallSession | None = None
    try:
        call, agent, contact = await asyncio.to_thread(_load_call_and_agent, call_id)
        if not call:
            logger.error("[call=%s] Stream connected for unknown call_id — closing", call_id)
            await websocket.close()
            return
        if not agent:
            logger.warning("[call=%s] no agent attached — playing fallback greeting only, no conversation loop", call_id)

        session = CallSession(
            call_id=call_id,
            agent=agent,
            contact_name=contact.name if contact else None,
            contact_phone=contact.phone if contact else None,
            vobiz_call_uuid=call.vobiz_call_uuid,
        )

        started = False
        while True:
            if not started:
                try:
                    message = await asyncio.wait_for(websocket.receive_json(), timeout=settings.ws_start_timeout_s)
                except asyncio.TimeoutError:
                    logger.warning("[call=%s] WS_START_TIMEOUT after %.1fs — closing", call_id, settings.ws_start_timeout_s)
                    transition_state(session, CallState.FAILED)
                    await websocket.close()
                    return
            else:
                message = await websocket.receive_json()
            event = message.get("event")

            if event == "start":
                started = True
                start_info = message["start"]
                session.stream_id = start_info["streamId"]
                media_format = start_info.get("mediaFormat") or {}
                if "sampleRate" not in media_format:
                    logger.warning(
                        "[call=%s] Vobiz start event had no mediaFormat.sampleRate, defaulting to 8000 — "
                        "verify this matches the actual stream rate or STT input will be corrupted",
                        call_id,
                    )
                session.inbound_sample_rate = media_format.get("sampleRate", 8000)
                logger.info("[call=%s] START_RECEIVED: %s", call_id, start_info)
                transition_state(session, CallState.GREETING_GENERATING)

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
                logger.info("[call=%s] GREETING_TEXT_READY", call_id)

                if agent:
                    audio_bytes, tts_provider = await asyncio.to_thread(
                        conversation_turn.synthesize_speech, agent, greeting_text
                    )
                    session.last_tts_provider = tts_provider
                else:
                    audio_bytes = await asyncio.to_thread(_fallback_greeting_pcm, greeting_text)

                if audio_bytes:
                    logger.info("[call=%s] GREETING_TTS_READY provider=%s", call_id, session.last_tts_provider)
                    session.is_agent_speaking = True
                    session.greeting_in_progress = True
                    session.greeting_started_at = time.monotonic()
                    session.pending_checkpoint_name = "greeting_done"
                    session.pending_checkpoint_started_at = time.monotonic()
                    transition_state(session, CallState.GREETING_PLAYING)
                    # Discard anything that may have already accumulated in the brief window
                    # between call-connect and the greeting being ready (e.g. a reflexive
                    # "hello?" the instant the customer picked up) — the greeting always plays
                    # from a clean slate and nothing said before/during it carries into turn 1.
                    conversation_turn.cancel_stt_stream(session)
                    session.audio_buffer = bytearray()
                    session.utterance_started = False
                    session.first_speech_ts = None
                    session.last_speech_ts = None
                    session.speech_segment_count = 0
                    session.prev_frame_was_speech = False
                    conversation_turn._mark_agent_audio_sent(
                        session, audio_bytes, conversation_turn.TTS_PCM_SAMPLE_RATE
                    )
                    await conversation_turn.play_pcm(
                        websocket, session.stream_id, audio_bytes, conversation_turn.TTS_PCM_SAMPLE_RATE
                    )
                    logger.info("[call=%s] PLAY_AUDIO_SENT (greeting)", call_id)
                    await websocket.send_json(
                        {"event": "checkpoint", "streamId": session.stream_id, "name": "greeting_done"}
                    )
                    logger.info("[call=%s] CHECKPOINT_SENT name=greeting_done", call_id)
                    session.history.append({"role": "assistant", "content": greeting_text})
                    session.transcript_log.append(
                        {"role": "assistant", "content": greeting_text, "ts": conversation_turn.now_iso()}
                    )
                else:
                    logger.warning("[call=%s] no greeting audio produced (TTS unavailable)", call_id)
                    session.listening_since = time.monotonic()
                    transition_state(session, CallState.LISTENING)

            elif event == "media":
                if not agent:
                    continue  # no agent attached — nothing to do with inbound audio

                frame_bytes = base64.b64decode(message["media"]["payload"])
                now = time.monotonic()

                if (
                    session.greeting_in_progress
                    and session.greeting_started_at is not None
                    and now - session.greeting_started_at > settings.greeting_playback_timeout_s
                ):
                    logger.warning(
                        "[call=%s] GREETING_PLAYBACK_TIMEOUT after %.1fs — Vobiz's playedStream "
                        "confirmation is missing or badly delayed; clearing it so listening can "
                        "resume instead of staying silent for the rest of the call",
                        call_id, now - session.greeting_started_at,
                    )
                    session.greeting_in_progress = False
                    session.is_agent_speaking = False
                    session.agent_audio_playing_until = None
                    session.pending_checkpoint_name = None
                    session.listening_since = now
                    transition_state(session, CallState.LISTENING)
                elif (
                    session.is_agent_speaking
                    and not session.greeting_in_progress
                    and session.pending_checkpoint_name is not None
                    and session.pending_checkpoint_started_at is not None
                    and now - session.pending_checkpoint_started_at > settings.playback_checkpoint_timeout_s
                ):
                    logger.warning(
                        "[call=%s] PLAYBACK_CHECKPOINT_TIMEOUT name=%s after %.1fs — Vobiz's "
                        "playedStream confirmation is missing; resuming listening anyway",
                        call_id, session.pending_checkpoint_name, now - session.pending_checkpoint_started_at,
                    )
                    session.is_agent_speaking = False
                    session.agent_audio_playing_until = None
                    session.pending_checkpoint_name = None
                    session.listening_since = now
                    transition_state(session, CallState.LISTENING)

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
                    # Anchored to when the agent's queued audio actually FINISHES playing on the
                    # caller's line, not when it was sent (sending is near-instant; playback of a
                    # multi-second sentence is not) — otherwise this window lapses mid-playback
                    # for anything longer than ECHO_SUPPRESSION_MS and the agent's own echo can
                    # false-trigger a barge-in partway through its own reply.
                    in_echo_window = (
                        session.agent_audio_playing_until is not None
                        and now < session.agent_audio_playing_until + vad.ECHO_SUPPRESSION_MS / 1000
                    )
                    if speech and not in_echo_window:
                        if session.barge_speech_start_ts is None:
                            session.barge_speech_start_ts = now
                        sustain_s = vad.barge_in_sustain_ms(agent.barge_in_sensitivity or 50) / 1000
                        if now - session.barge_speech_start_ts >= sustain_s:
                            await websocket.send_json({"event": "clearAudio", "streamId": session.stream_id})
                            session.is_agent_speaking = False
                            session.agent_audio_playing_until = None
                            session.pending_checkpoint_name = None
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
                            conversation_turn.maybe_start_stt_stream(session, agent)
                            conversation_turn.feed_stt_stream(session, frame_bytes)
                            transition_state(session, CallState.USER_SPEAKING)
                    else:
                        session.barge_speech_start_ts = None
                    continue

                # Caller-silence handling: only while genuinely listening (no partial utterance
                # buffered) — reprompt once, then end the call gracefully on the next timeout.
                if not speech and not session.utterance_started and session.listening_since is not None:
                    silence_elapsed = now - session.listening_since
                    if silence_elapsed > settings.caller_silence_timeout_s:
                        if session.consecutive_silence_timeouts == 0:
                            session.consecutive_silence_timeouts = 1
                            logger.warning("[call=%s] CALLER_SILENCE_TIMEOUT count=1 — reprompting", call_id)
                            await conversation_turn.speak_recovery_message(
                                session, websocket, agent, "Hello, are you still there?", "silence_prompt_done"
                            )
                        else:
                            logger.warning("[call=%s] CALLER_SILENCE_TIMEOUT count=2 — ending call", call_id)
                            transition_state(session, CallState.ENDING)
                            await conversation_turn.speak_recovery_message(
                                session, websocket, agent, "I'll end the call for now. Thank you.", "silence_end_done"
                            )
                            await asyncio.to_thread(conversation_turn.end_call_via_vobiz, session)
                            await websocket.close()
                            return
                    continue

                if speech:
                    if not session.prev_frame_was_speech and session.utterance_started:
                        session.speech_segment_count += 1
                    if not session.utterance_started:
                        logger.info("[call=%s] SPEECH_STARTED", call_id)
                        transition_state(session, CallState.USER_SPEAKING)
                        conversation_turn.maybe_start_stt_stream(session, agent)
                    session.utterance_started = True
                    session.last_speech_ts = now
                    session.consecutive_silence_timeouts = 0
                    if session.first_speech_ts is None:
                        session.first_speech_ts = now
                session.prev_frame_was_speech = speech
                session.audio_buffer.extend(frame_bytes)
                conversation_turn.feed_stt_stream(session, frame_bytes)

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
                    logger.info("[call=%s] SPEECH_ENDED", call_id)
                    utterance = bytes(session.audio_buffer)
                    session.audio_buffer = bytearray()
                    session.utterance_started = False
                    session.first_speech_ts = None
                    session.last_speech_ts = None
                    session.speech_segment_count = 0
                    session.prev_frame_was_speech = False
                    # Reset the caller-silence clock here too, not just on entering LISTENING
                    # from a checkpoint — otherwise a long utterance makes the very next silent
                    # frame look like a long silence (measured from whenever LISTENING last
                    # began, not from now), falsely triggering CALLER_SILENCE_TIMEOUT while the
                    # turn is still being processed.
                    session.listening_since = now
                    # Captured immediately at dispatch (not left for handle_turn to self-assign
                    # partway through, after STT/KB) so a disconnect during STT/KB can still find
                    # and cancel this task, not just once it reaches the LLM/TTS stage.
                    session.current_turn_task = asyncio.create_task(
                        conversation_turn.handle_turn(session, websocket, utterance)
                    )

            elif event == "playedStream":
                # Flat like checkpoint/clearAudio ({"event": ..., "streamId": ...}), not nested
                # under a "playedStream" key — falls back to the nested shape defensively in case
                # the live payload differs from what Vobiz's docs describe.
                name = message.get("name")
                if name is None and isinstance(message.get("playedStream"), dict):
                    name = message["playedStream"].get("name")
                logger.info("[call=%s] PLAYED_STREAM name=%s", call_id, name)

                if session.pending_checkpoint_name is not None and name is not None and name != session.pending_checkpoint_name:
                    # Stale/mismatched confirmation (e.g. a delayed one arriving after a timeout
                    # already moved on) — never clear state for a different playback than the one
                    # actually pending.
                    continue

                session.is_agent_speaking = False
                session.agent_audio_playing_until = None
                session.greeting_in_progress = False
                session.pending_checkpoint_name = None
                session.listening_since = time.monotonic()
                transition_state(session, CallState.LISTENING)

            elif event == "clearedAudio":
                logger.info("[call=%s] Stream event: clearedAudio", call_id)

            else:
                # No event handled here before now — an unrecognized event name from Vobiz was
                # previously just silently dropped, indistinguishable from nothing happening at
                # all. Logging it is what let a real "no response after greeting" incident
                # actually be diagnosed instead of guessed at. (Vobiz never sends an inbound
                # "stop" — hangup is detected via WebSocketDisconnect below, per Vobiz's own docs.)
                logger.warning(
                    "[call=%s] unrecognized Vobiz stream event %r — message: %s",
                    call_id, event, str(message)[:500],
                )

    except WebSocketDisconnect:
        logger.info("[call=%s] WEBSOCKET_DISCONNECTED stream=%s", call_id, session.stream_id if session else None)
    except Exception:
        # Wraps the DB lookup too now (not just the event loop) — a failure there used to be
        # invisible to this exact log line, which cost real debugging time on a prior incident.
        logger.exception("[call=%s] Stream crashed", call_id)
        raise
    finally:
        if session is not None:
            # A turn-processing task can still be mid-flight (STT/KB/LLM/TTS for the caller's
            # last utterance) when the connection ends — cancel it and wait for it to actually
            # unwind *before* finalizing, so it never tries to send audio on this now-closed
            # WebSocket (which crashes with an ASGI "send after close" error), and so it isn't
            # still mutating session.transcript_log while finalize_call is reading it.
            task = session.current_turn_task
            if task is not None and not task.done():
                task.cancel()
                try:
                    await task
                except Exception:
                    pass
            conversation_turn.cancel_stt_stream(session)
            transition_state(session, CallState.ENDING)
            await asyncio.to_thread(conversation_turn.finalize_call, call_id, session)
