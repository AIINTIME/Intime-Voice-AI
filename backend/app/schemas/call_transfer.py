from typing import Literal

from app.schemas.base import CamelModel


class SipHeader(CamelModel):
    key: str
    value: str


class CallTransfer(CamelModel):
    """One phone/human transfer an agent can trigger mid-call — see
    app/livekit/agent_session.py::build_transfer_tools for how this becomes a real LLM-callable
    tool, and app/services/livekit_dispatch.py for the real SIP calls it makes.

    sip_method drives the actual mechanism, not handoff_mode (they're expected to agree, but
    sip_method names the real SIP operation and is what the code branches on): "invite" dials the
    destination into the room alongside the agent (warm transfer — a real `CreateSIPParticipant`
    call, the same one already used to originate outbound calls); "refer" moves the caller's own
    SIP leg to the destination and drops it from the room (cold transfer — a real SIP REFER via
    `TransferSIPParticipant`), confirmed as a real, distinct capability of the installed
    livekit-api package, not an approximation.
    """

    name: str
    description: str = ""
    destination_mode: Literal["static", "dynamic"] = "static"
    phone_number: str
    phone_format: Literal["e164", "raw"] = "e164"
    extension: str = ""
    handoff_mode: Literal["cold", "warm"] = "warm"
    sip_method: Literal["invite", "refer"] = "invite"
    # "agent" leaves the SIP From header at the trunk's own default (the AI's own caller id);
    # "caller" overrides it to the original caller's number, so the human sees who's really
    # calling rather than the platform's number — a real SIPNamedDest.raw override, confirmed
    # against the installed CreateSIPParticipantRequest.sip_from_header field.
    displayed_caller_id: Literal["agent", "caller"] = "agent"
    ring_duration_sec: int = 30
    custom_sip_headers: list[SipHeader] = []
    talk_while_waiting: bool = False
    talk_while_waiting_message: str = ""
    enabled: bool = True
