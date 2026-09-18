"""LiveKit call-placement client — the "livekit" engine's equivalent of app/services/vobiz.py.

Originates an outbound call by asking LiveKit to create a SIP participant in a room, dialing out
through the Vobiz SIP trunk (the trunk product, not the REST API vobiz.py uses) that's already
configured to route through LiveKit's SIP endpoint. A `livekit-agents` worker (backend/livekit_worker/)
must already be running and registered to actually join that room and run the conversation.

NOT YET LIVE-TESTED — the one deliberate exception to this project's usual "never claim a provider
integration works without a real API call" standard. Every other adapter in this codebase was
live-verified before being called done; this one can't be, because there is no real LiveKit
project/SIP trunk wired up yet in this environment. This must be the first thing verified against a
real call once LIVEKIT_URL/LIVEKIT_API_KEY/LIVEKIT_API_SECRET and the Vobiz SIP trunk id are added
to .env — see backend/livekit_worker/README.md.
"""

import logging
import uuid

from livekit import api

from app.config import settings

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
    finally:
        await lk_api.aclose()

    logger.info("[call=%s] LIVEKIT_SIP_PARTICIPANT_CREATED room=%s", call_id, room_name)
    return {"request_uuid": participant.participant_id, "room_name": room_name}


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
