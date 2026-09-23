"""LiveKit call-placement client — the "livekit" engine's equivalent of app/services/vobiz.py.

Originates an outbound call by asking LiveKit to create a SIP participant in a room, dialing out
through the Vobiz SIP trunk (the trunk product, not the REST API vobiz.py uses) that's already
configured to route through LiveKit's SIP endpoint. A `livekit-agents` worker (backend/livekit_worker/)
must already be running and registered to actually join that room and run the conversation.

Explicitly requests agent dispatch (`agent_dispatch.create_dispatch`) right after creating the SIP
participant, rather than relying on LiveKit's "automatic dispatch" (any new room gets a job sent to
any worker with a matching `agent_name`, which is documented as the default when `agent_name` is
left empty). Switched to explicit dispatch after real production evidence: across ~16 hours and 3
separate worker connection sessions, with exactly one worker confirmed connected (checked directly
in the LiveKit Cloud dashboard) and a real test call confirmed placed during that window, the
worker's own logs never showed a single trace of a dispatched job — not even the earliest possible
log line. LiveKit's own docs, fetched directly, could not confirm one way or the other whether
automatic dispatch reliably applies to a room created via `CreateSIPParticipant` specifically on
LiveKit Cloud. Explicit dispatch has no such ambiguity — it's the one documented mechanism
guaranteed to deliver a job for a specific, named agent to a specific room, so this removes the
open question entirely rather than trying to explain it.
"""

import asyncio
import logging
import uuid

from livekit import api

from app.config import LIVEKIT_AGENT_NAME, settings

logger = logging.getLogger("livekit_dispatch")


class LiveKitNotConfigured(Exception):
    def __init__(self):
        super().__init__(
            "LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET / LIVEKIT_SIP_TRUNK_ID are not "
            "all set in .env"
        )


def _require_configured() -> None:
    if not all(
        [
            settings.livekit_url,
            settings.livekit_api_key,
            settings.livekit_api_secret,
            settings.livekit_sip_trunk_id,
        ]
    ):
        raise LiveKitNotConfigured()


async def place_call(to: str, call_id: uuid.UUID) -> dict:
    """Creates a LiveKit room (named after our own call_id, so the dispatched agent worker job
    can look up the matching Agent/Call row the same way telephony.py's WebSocket handler does
    for the "custom" engine) and asks LiveKit to dial `to` into it via the configured Vobiz SIP
    trunk. Returns a dict shaped like vobiz.place_call()'s result (a "request_uuid"-equivalent
    identifier) so the caller (telephony.py) can store it on the Call row the same way.
    """
    _require_configured()

    room_name = f"call-{call_id}"
    lk_api = api.LiveKitAPI(
        url=settings.livekit_url, api_key=settings.livekit_api_key, api_secret=settings.livekit_api_secret
    )
    try:
        participant = await lk_api.sip.create_sip_participant(
            api.CreateSIPParticipantRequest(
                sip_trunk_id=settings.livekit_sip_trunk_id,
                sip_call_to=to,
                room_name=room_name,
                participant_identity=f"caller-{call_id}",
            )
        )
        logger.info("[call=%s] LIVEKIT_SIP_PARTICIPANT_CREATED room=%s", call_id, room_name)

        await lk_api.agent_dispatch.create_dispatch(
            api.CreateAgentDispatchRequest(agent_name=LIVEKIT_AGENT_NAME, room=room_name)
        )
        logger.info("[call=%s] LIVEKIT_AGENT_DISPATCH_REQUESTED room=%s agent_name=%s", call_id, room_name, LIVEKIT_AGENT_NAME)
    finally:
        await lk_api.aclose()

    return {"request_uuid": participant.participant_id, "room_name": room_name}


def place_call_sync(to: str, call_id: uuid.UUID) -> dict:
    """Sync wrapper around place_call() for the two call-placement sites that are plain (sync)
    functions rather than async FastAPI routes — scheduled_calls.py's immediate-call branch and
    scheduler.py's due-call poller. Both already run off the event loop (a threadpool-run sync
    route, and a function invoked via asyncio.to_thread), so asyncio.run() here is safe: it starts
    a fresh event loop in that thread rather than colliding with one already running there."""
    return asyncio.run(place_call(to=to, call_id=call_id))


async def end_call(room_name: str) -> None:
    """Deletes the LiveKit room, ending the call — the "livekit" engine's equivalent of
    vobiz.hangup_call(). Unlike Vobiz's keepCallAlive="true" quirk, a LiveKit room's SIP
    participant is dropped and the underlying call ended as soon as the room is deleted."""
    _require_configured()
    lk_api = api.LiveKitAPI(
        url=settings.livekit_url, api_key=settings.livekit_api_key, api_secret=settings.livekit_api_secret
    )
    try:
        await lk_api.room.delete_room(api.DeleteRoomRequest(room=room_name))
    finally:
        await lk_api.aclose()
    logger.info("LIVEKIT_ROOM_DELETED room=%s", room_name)
