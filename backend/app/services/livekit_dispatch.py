"""LiveKit call-placement client — originates a real outbound call.

Originates an outbound call by asking LiveKit to create a SIP participant in a room, dialing out
through the Vobiz SIP trunk (a distinct product from Vobiz's own REST API) that's already
configured to route through LiveKit's SIP endpoint. A `livekit-agents` worker (backend/app/livekit/)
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
import re
import uuid
from datetime import timedelta

from livekit import api

from app.config import LIVEKIT_AGENT_NAME, settings
from app.schemas.call_transfer import CallTransfer
from app.services import dial_gateway
from app.services.dial_gateway import DialTicket

logger = logging.getLogger("livekit_dispatch")

# A bare 10-digit Indian mobile (starts 6-9) or the same with a leading 91, no "+". Contacts are
# very often saved this way (no country code entered) and this trunk's default market is India.
_BARE_INDIAN_MOBILE = re.compile(r"^[6-9]\d{9}$")
_INDIA_PREFIXED = re.compile(r"^91[6-9]\d{9}$")
_E164_RE = re.compile(r"^\+[1-9]\d{6,14}$")


def normalize_dial_number(raw: str) -> str:
    """Returns `raw` as a full E.164 number LiveKit/Vobiz can actually route, or raises ValueError.

    A number with no country code looks, to the SIP trunk, like a different (often invalid)
    destination — it gets rejected at the carrier before the real phone ever rings, while
    place_call() itself still reports success (it only confirms the INVITE was accepted, see this
    module's docstring), so the failure was invisible until logs were checked by hand (seen for
    real 2026-11-27: a contact saved as "9330415895" dialed clean, was never received, and the SIP
    leg came back `USER_REJECTED` ~20s later).

    Tolerates spaces, dashes, brackets and a leading "00" the same way
    app/routers/public_demo.py::normalize_indian_number does; a bare/91-prefixed Indian mobile is
    normalized to +91XXXXXXXXXX, anything else must already carry its own + country code (so a
    Dhaka or Dubai number already in E.164 is passed through unchanged, not assumed Indian).
    """
    cleaned = re.sub(r"[\s\-().]", "", raw or "")
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]
    if _BARE_INDIAN_MOBILE.fullmatch(cleaned):
        cleaned = "+91" + cleaned
    elif _INDIA_PREFIXED.fullmatch(cleaned):
        cleaned = "+" + cleaned
    if not _E164_RE.fullmatch(cleaned):
        raise ValueError(
            f"'{raw}' is not a dialable number — use full international format such as "
            "+919876543210, or a bare 10-digit Indian mobile."
        )
    return cleaned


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


def build_lk_api() -> api.LiveKitAPI:
    """The one place that constructs a LiveKit control-plane client — reused by every function in
    this module (and, for call transfers, by app/livekit/agent_session.py) instead of repeating
    this 3-line construction at each call site."""
    _require_configured()
    return api.LiveKitAPI(
        url=settings.livekit_url, api_key=settings.livekit_api_key, api_secret=settings.livekit_api_secret
    )


async def place_call(
    to: str, call_id: uuid.UUID, *, ticket: DialTicket, from_number: str | None = None, trunk_id: str | None = None
) -> dict:
    """Creates a LiveKit room (named after our own call_id, so the dispatched agent worker job
    can recover the matching Agent/Call row from the room name alone — see
    app/livekit/worker.py's `_call_id_from_room_name`) and asks LiveKit to dial `to` into it via
    the configured Vobiz SIP trunk. Returns a dict with a "request_uuid"-equivalent identifier so
    the caller (app/routers/outbound.py) can store it on the Call row.

    `from_number` overrides the SIP From header (the Caller ID the callee sees) — passed by the
    caller when the placing agent has a Telephony "Handle Outbound"/"Handle Both" number assigned
    (app/services/livekit_inbound.py::resolve_outbound_caller_number). None (the default) leaves
    the trunk's own configured caller id in place, unchanged from this function's original
    behavior. Kept as a plain string param rather than resolving it here — this module stays
    LiveKit-API-only with no DB dependency of its own, same as before this feature existed.

    `trunk_id` picks a different LiveKit outbound trunk than the default — the caller passes the
    one matching the carrier the `from_number` was bought from (see
    app/services/livekit_inbound.py::resolve_outbound_trunk_id), since a number can only be
    presented over its own carrier's trunk. None uses the default Vobiz trunk, as before.

    `ticket` is the proof from app/services/dial_gateway.py::authorize() that this number went through the dial
    gateway. Without a ticket for this same number the call is refused (GatewayBypass): this is the single door to
    the carrier, so a dial path that skips the gateway cannot dial. The ticket is for the number as the caller gave
    it, so it is checked BEFORE the number is normalised (normalising can add +91, which would change its digits).

    Raises ValueError (via normalize_dial_number) if `to` cannot be made into a real E.164 number —
    every caller already wraps this in a broad `except Exception` that marks the Call row failed
    with the message, so this surfaces as a clear, visible failure instead of a silent SIP reject.
    """
    dial_gateway.require_ticket(ticket, to)
    to = normalize_dial_number(to)
    room_name = f"call-{call_id}"
    lk_api = build_lk_api()
    try:
        participant = await lk_api.sip.create_sip_participant(
            api.CreateSIPParticipantRequest(
                sip_trunk_id=trunk_id or settings.livekit_sip_trunk_id,
                sip_call_to=to,
                room_name=room_name,
                participant_identity=f"caller-{call_id}",
                # SIPNamedDest(raw=...) is rejected by LiveKit server for this field -- real
                # production error: "from header must specify values, not raw uri". Confirmed
                # via the installed protobuf descriptors that values (a structured SIPUri with
                # user/host/etc.) is what the From header actually requires; only user needs
                # setting here -- the trunk supplies the rest of the URI itself.
                sip_from_header=api.SIPNamedDest(values=api.SIPUri(user=from_number)) if from_number else None,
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


def place_call_sync(
    to: str, call_id: uuid.UUID, *, ticket: DialTicket, from_number: str | None = None, trunk_id: str | None = None
) -> dict:
    """Sync wrapper around place_call() for call-placement sites that are plain (sync) functions
    rather than async FastAPI routes — scheduled_calls.py's immediate-call branch (used by both
    Schedule Calls and Bulk Call from CSV, both plain def routes) and scheduler.py's due-call
    poller. Every caller MUST already be running off the event loop — either a plain def FastAPI
    route (which FastAPI runs in its thread pool) or a function invoked via asyncio.to_thread —
    never an async def route calling this directly, which would already be running ON the event
    loop and make asyncio.run() raise "cannot be called from a running event loop" (a real bug
    this caused once, when Bulk Call from CSV's route was briefly declared async def)."""
    return asyncio.run(place_call(to=to, call_id=call_id, ticket=ticket, from_number=from_number, trunk_id=trunk_id))


async def end_call(room_name: str) -> None:
    """Deletes the LiveKit room, ending the call — the "livekit" engine's equivalent of
    vobiz.hangup_call(). Unlike Vobiz's keepCallAlive="true" quirk, a LiveKit room's SIP
    participant is dropped and the underlying call ended as soon as the room is deleted."""
    lk_api = build_lk_api()
    try:
        await lk_api.room.delete_room(api.DeleteRoomRequest(room=room_name))
    finally:
        await lk_api.aclose()
    logger.info("LIVEKIT_ROOM_DELETED room=%s", room_name)


def _sip_from_header(
    transfer: CallTransfer, caller_phone: str | None, from_number: str | None = None
) -> api.SIPNamedDest | None:
    """The transfer leg always presents the AGENT's own outbound number (`from_number`) as caller ID, exactly like
    place_call() does for the call itself. (Agent Studio no longer offers a choice: presenting the original caller's
    number was refused by carriers that require an owned caller ID, and a transfer that presented nothing was refused in
    production with "403 Forbidden (permission_denied)" while the call's own leg, which sets this header, went through.)
    `transfer.displayed_caller_id` and `caller_phone` are kept only so already-saved transfers and callers keep working;
    a saved "caller" value is treated as "agent". Unset only when no outbound number is known (the trunk's own default).

    LiveKit requires the structured `values` field for sip_from_header, not `raw` (the real from-header production
    error noted in place_call())."""
    if from_number:
        return api.SIPNamedDest(values=api.SIPUri(user=from_number))
    return None


def build_transfer_dial_request(
    *,
    room_name: str,
    call_id: uuid.UUID,
    transfer: CallTransfer,
    caller_phone: str | None,
    trunk_id: str | None = None,
    from_number: str | None = None,
) -> api.CreateSIPParticipantRequest:
    """The exact request a warm transfer sends (split out so it can be checked without a network call).

    `wait_until_answered=True` is what makes this a real transfer: without it LiveKit returns as soon as the SIP INVITE
    is *sent* (about a second), so a busy / rejected / not-permitted / unanswered destination looked like success
    (seen in production 2026-11-10: three "OK" transfers, nobody ever joined). With it the call below only returns once
    the human has answered, and raises a SipCallError carrying the SIP status (e.g. 486 Busy Here) otherwise.
    `trunk_id` should be the trunk the call itself went out on; None falls back to the default trunk."""
    return api.CreateSIPParticipantRequest(
        sip_trunk_id=trunk_id or settings.livekit_sip_trunk_id,
        sip_call_to=transfer.phone_number,
        room_name=room_name,
        participant_identity=f"transfer-{call_id}",
        headers={h.key: h.value for h in transfer.custom_sip_headers},
        ringing_timeout=timedelta(seconds=transfer.ring_duration_sec or 30),
        sip_from_header=_sip_from_header(transfer, caller_phone, from_number),
        wait_until_answered=True,
    )


async def dial_transfer_participant(
    *,
    room_name: str,
    call_id: uuid.UUID,
    transfer: CallTransfer,
    caller_phone: str | None,
    trunk_id: str | None = None,
    from_number: str | None = None,
) -> api.SIPParticipantInfo:
    """Warm transfer: dials transfer.phone_number into the already-live call room as a new SIP
    participant — the exact same create_sip_participant call place_call() already makes to
    originate outbound calls, just fired mid-call instead of at call start. The agent and the
    original caller both stay in the room; the human simply joins them. Returns only once the human
    has answered; raises (SipCallError with the SIP status) if they did not."""
    lk_api = build_lk_api()
    try:
        return await lk_api.sip.create_sip_participant(
            build_transfer_dial_request(
                room_name=room_name, call_id=call_id, transfer=transfer, caller_phone=caller_phone,
                trunk_id=trunk_id, from_number=from_number,
            )
        )
    finally:
        await lk_api.aclose()


async def start_call_recording(room_name: str, call_id: uuid.UUID, object_key: str | None = None, own_storage=None) -> str | None:
    """Starts a real LiveKit Room Composite Egress — audio-only — that uploads directly to the
    private S3 bucket configured in settings (app/services/s3_storage.py owns reading it back).
    The resulting object's key is fully deterministic (same computation as
    s3_storage.recording_object_key), so nothing needs to correlate an egress_id back to a file
    location — the caller (app/livekit/worker.py) can commit that key to the Call row immediately,
    before the recording even finishes uploading. The caller passes `object_key` (the company's folder
    `voiceai-recordings/tenant_<last 6>/<call id>.mp3`); without it the flat `voiceai-recordings/` key is used.
    `own_storage` (a tenant_storage.CustomStorage) makes the egress upload to the company's OWN bucket with its saved AWS keys instead
    of the platform bucket. Those keys were tested when the company saved them in Settings; nothing is re-checked here. If the upload
    cannot start the call goes on with no recording: it is never saved to the platform bucket instead.

    Returns the started egress_id (to be passed to stop_call_recording when the call ends), or
    None if S3 isn't configured or starting the egress failed — recording is a real enhancement,
    not something that should be able to break call setup if misconfigured, same posture as
    build_noise_cancellation.
    """
    from app.services.s3_storage import ensure_recording_folders, is_configured, recording_object_key

    if own_storage is None and not is_configured():
        logger.warning("[call=%s] LIVEKIT_RECORDING_SKIPPED — S3 not configured", call_id)
        return None
    final_key = object_key or recording_object_key(str(call_id))
    # Make the recordings folders if they are not in the bucket yet (first recording ever, or a company's first). Best effort, off the loop.
    await asyncio.to_thread(ensure_recording_folders, final_key, own_storage)
    s3_target = (
        api.S3Upload(
            access_key=own_storage.aws_access_key_id, secret=own_storage.aws_secret_access_key,
            region=own_storage.aws_region, bucket=own_storage.s3_bucket,
        )
        if own_storage is not None
        else api.S3Upload(
            access_key=settings.s3_access_key_id, secret=settings.s3_secret_access_key,
            region=settings.s3_region, bucket=settings.s3_bucket,
        )
    )

    lk_api = build_lk_api()
    try:
        info = await lk_api.egress.start_room_composite_egress(
            api.RoomCompositeEgressRequest(
                room_name=room_name,
                audio_only=True,
                file_outputs=[
                    api.EncodedFileOutput(
                        file_type=api.EncodedFileType.MP3,
                        filepath=final_key,
                        s3=s3_target,
                    )
                ],
            )
        )
        logger.info("[call=%s] LIVEKIT_RECORDING_STARTED egress_id=%s", call_id, info.egress_id)
        return info.egress_id
    except Exception:
        logger.exception("[call=%s] LIVEKIT_RECORDING_START_FAILED — continuing without recording", call_id)
        return None
    finally:
        await lk_api.aclose()


async def stop_call_recording(egress_id: str, call_id: uuid.UUID, *, timeout_s: float = 8.0) -> None:
    """Best-effort: LiveKit also auto-stops a room composite egress when the room itself closes
    (every participant gone), so this is a belt-and-braces explicit stop for the common case where
    our own code already knows the call is over, not the only way it ever ends.

    Bounded by `timeout_s` (2026-12-02): this call used to be able to hang indefinitely on a slow
    LiveKit API response, which was long enough for the Agents worker's own "entrypoint didn't exit
    in time" watchdog to force-cancel the call's entrypoint — see the finalize/stop-recording
    ordering note in app/livekit/worker.py for why that's dangerous on its own, but this still
    shouldn't be the thing causing the overrun in the first place."""
    lk_api = build_lk_api()
    try:
        await asyncio.wait_for(lk_api.egress.stop_egress(api.StopEgressRequest(egress_id=egress_id)), timeout=timeout_s)
        logger.info("[call=%s] LIVEKIT_RECORDING_STOPPED egress_id=%s", call_id, egress_id)
    except asyncio.TimeoutError:
        logger.warning("[call=%s] LIVEKIT_RECORDING_STOP_TIMEOUT egress_id=%s timeout_s=%s", call_id, egress_id, timeout_s)
    except Exception:
        logger.exception("[call=%s] LIVEKIT_RECORDING_STOP_FAILED egress_id=%s", call_id, egress_id)
    finally:
        await lk_api.aclose()


async def cold_transfer_caller(
    *, room_name: str, caller_identity: str, transfer: CallTransfer
) -> api.TransferSIPParticipantResponse:
    """Cold transfer: a real SIP REFER (TransferSIPParticipant) that moves the CALLER's own phone
    leg to transfer.phone_number and removes it from the LiveKit room — the caller ends up talking
    directly to the human, off-platform; the agent is not part of that conversation afterward.
    Distinct from dial_transfer_participant, which only adds a participant and never removes one.
    """
    lk_api = build_lk_api()
    try:
        return await lk_api.sip.transfer_sip_participant(
            api.TransferSIPParticipantRequest(
                participant_identity=caller_identity,
                room_name=room_name,
                transfer_to=transfer.phone_number,
                headers={h.key: h.value for h in transfer.custom_sip_headers},
                ringing_timeout=timedelta(seconds=transfer.ring_duration_sec or 30),
            )
        )
    finally:
        await lk_api.aclose()
