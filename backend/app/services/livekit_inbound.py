"""Provisions the real LiveKit-side SIP resources behind one Telephony "Phone Number" row —
an inbound trunk (registers the number with LiveKit) and a dispatch rule (tells LiveKit to create
a room and auto-dispatch our worker into it the moment that number is called). Both real,
confirmed primitives of the installed livekit-api package, distinct from the outbound dial path
(app/services/livekit_dispatch.py) which only ever creates outbound SIP participants.

This is LiveKit-side registration only — pointing the actual telephony provider's SIP trunk at
LiveKit's own SIP URI so calls to this number ever reach LiveKit in the first place is a one-time
account/infra step outside this codebase (the provider's own dashboard), not something any code
here can do.
"""

import json
import logging
import uuid

from livekit import api
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import LIVEKIT_AGENT_NAME
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.services.livekit_dispatch import build_lk_api

logger = logging.getLogger("livekit_inbound")


def resolve_outbound_caller_number(db: Session, agent_id: uuid.UUID | None) -> str | None:
    """The real Caller ID an outbound call should present — the phone number behind this agent's
    enabled "outbound" AgentRoutingRule, if any (see app/services/livekit_dispatch.py::place_call's
    `from_number` param). Returns None (trunk's own default caller id) if the agent has no such
    rule."""
    if not agent_id:
        return None
    return db.scalar(
        select(PhoneNumber.number)
        .join(AgentRoutingRule, AgentRoutingRule.phone_number_id == PhoneNumber.id)
        .where(
            AgentRoutingRule.agent_id == agent_id,
            AgentRoutingRule.direction == "outbound",
            AgentRoutingRule.enabled.is_(True),
            PhoneNumber.enabled.is_(True),
        )
    )


async def provision_inbound_number(*, number: str, routing_rule_id: uuid.UUID, label: str | None) -> tuple[str, str]:
    """Creates a real SIP inbound trunk for `number`, then a dispatch rule that auto-dispatches
    our worker into a fresh room per call, with this AgentRoutingRule's own id embedded as job
    metadata — app/livekit/worker.py reads that metadata to know which Agent to load, without
    needing to parse or guess anything from the call itself. Returns (trunk_id, dispatch_rule_id).

    Raises on failure — the caller (app/routers/agent_routing_rules.py) is expected to not persist
    a "provisioned" state if this raises, since a half-created trunk-with-no-rule can never route
    a real call anyway.
    """
    lk_api = build_lk_api()
    try:
        trunk = await lk_api.sip.create_sip_inbound_trunk(
            api.CreateSIPInboundTrunkRequest(
                trunk=api.SIPInboundTrunkInfo(
                    name=label or f"omnibound-inbound-{number}",
                    numbers=[number],
                )
            )
        )
        logger.info("LIVEKIT_INBOUND_TRUNK_CREATED number=%s trunk_id=%s", number, trunk.sip_trunk_id)

        rule = await lk_api.sip.create_sip_dispatch_rule(
            api.CreateSIPDispatchRuleRequest(
                rule=api.SIPDispatchRule(
                    dispatch_rule_individual=api.SIPDispatchRuleIndividual(room_prefix="call-in-")
                ),
                trunk_ids=[trunk.sip_trunk_id],
                name=label or f"omnibound-inbound-rule-{number}",
                room_config=api.RoomConfiguration(
                    agents=[
                        api.RoomAgentDispatch(
                            agent_name=LIVEKIT_AGENT_NAME,
                            metadata=json.dumps({"routing_rule_id": str(routing_rule_id)}),
                        )
                    ]
                ),
            )
        )
        logger.info(
            "LIVEKIT_INBOUND_DISPATCH_RULE_CREATED number=%s rule_id=%s", number, rule.sip_dispatch_rule_id
        )
        return trunk.sip_trunk_id, rule.sip_dispatch_rule_id
    finally:
        await lk_api.aclose()


async def deprovision_inbound_number(*, trunk_id: str | None, dispatch_rule_id: str | None) -> None:
    """Removes the real LiveKit-side resources behind a Phone Number row — called when a number
    is deleted, disabled, or reassigned to a different agent (reassignment deprovisions the old
    rule/trunk and provisions fresh ones, rather than trying to mutate them in place, since the
    only thing that actually changes is the embedded metadata inside a dispatch rule most SDKs
    don't expose a partial-update for cleanly). Best-effort: logs and continues past either
    delete failing, since a stale LiveKit-side resource with no matching DB row is inert (nothing
    references it), not the kind of failure that should block the DB-side change the user asked
    for.
    """
    lk_api = build_lk_api()
    try:
        if dispatch_rule_id:
            try:
                await lk_api.sip.delete_sip_dispatch_rule(
                    api.DeleteSIPDispatchRuleRequest(sip_dispatch_rule_id=dispatch_rule_id)
                )
            except Exception:
                logger.exception("LIVEKIT_INBOUND_DISPATCH_RULE_DELETE_FAILED rule_id=%s", dispatch_rule_id)
        if trunk_id:
            try:
                await lk_api.sip.delete_sip_trunk(api.DeleteSIPTrunkRequest(sip_trunk_id=trunk_id))
            except Exception:
                logger.exception("LIVEKIT_INBOUND_TRUNK_DELETE_FAILED trunk_id=%s", trunk_id)
    finally:
        await lk_api.aclose()
