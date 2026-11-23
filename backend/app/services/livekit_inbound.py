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

from app.config import LIVEKIT_AGENT_NAME, settings
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.phone_number import PhoneNumber
from app.services.dial_codes import dial_code_of
from app.services.livekit_dispatch import build_lk_api

logger = logging.getLogger("livekit_inbound")


def outbound_numbers_for_agent(db: Session, agent_id: uuid.UUID | None) -> list[str]:
    """Every enabled number mapped as "outbound" to this agent, oldest rule first (a stable order)."""
    if not agent_id:
        return []
    return list(
        db.scalars(
            select(PhoneNumber.number)
            .join(AgentRoutingRule, AgentRoutingRule.phone_number_id == PhoneNumber.id)
            .where(
                AgentRoutingRule.agent_id == agent_id,
                AgentRoutingRule.direction == "outbound",
                AgentRoutingRule.enabled.is_(True),
                PhoneNumber.enabled.is_(True),
            )
            .order_by(AgentRoutingRule.created_at, PhoneNumber.number)
        )
    )


def resolve_outbound_caller_number(db: Session, agent_id: uuid.UUID | None, to_number: str | None = None) -> str | None:
    """The real Caller ID an outbound call should present — the phone number behind this agent's
    enabled "outbound" AgentRoutingRule, if any (see app/services/livekit_dispatch.py::place_call's
    `from_number` param). Returns None (trunk's own default caller id) if the agent has no such
    rule.

    An agent can have several outbound numbers (e.g. an Indian Vobiz one and a US Twilio one). When the destination is
    known (`to_number`), the number whose country calling code matches it is used; with no match, or no destination, the
    oldest mapped number is used, so the choice is always the same for the same inputs."""
    numbers = outbound_numbers_for_agent(db, agent_id)
    if not numbers:
        return None
    wanted = dial_code_of(to_number)
    if wanted:
        for number in numbers:
            if dial_code_of(number) == wanted:
                return number
    return numbers[0]


def resolve_inbound_number(db: Session, agent_id: uuid.UUID | None) -> str | None:
    """The phone number behind this agent's enabled "inbound" AgentRoutingRule — the number customers dial to reach it.
    Used as the caller ID of a call transfer for an agent that has no outbound mapping (an inbound-only agent), since a
    carrier refuses a transfer leg that presents no registered caller ID. If the agent has several inbound numbers the
    oldest rule wins, so the answer is stable. None if it has none."""
    if not agent_id:
        return None
    return db.scalar(
        select(PhoneNumber.number)
        .join(AgentRoutingRule, AgentRoutingRule.phone_number_id == PhoneNumber.id)
        .where(
            AgentRoutingRule.agent_id == agent_id,
            AgentRoutingRule.direction == "inbound",
            AgentRoutingRule.enabled.is_(True),
            PhoneNumber.enabled.is_(True),
        )
        .order_by(AgentRoutingRule.created_at)
        .limit(1)
    )


def resolve_outbound_trunk_id(db: Session, number: str | None) -> str | None:
    """The LiveKit outbound trunk an outbound call presenting `number` as its Caller ID must dial
    through: the one configured (LIVEKIT_OUTBOUND_TRUNK_IDS) for the carrier that number was bought
    from. Returns None — meaning "use the default trunk" — for no number, a manually added number,
    or a carrier with no trunk configured, so existing behaviour is unchanged unless an admin has
    set a trunk up for that carrier."""
    if not number:
        return None
    provider = db.scalar(select(PhoneNumber.provider).where(PhoneNumber.number == number))
    if not provider:
        return None
    trunk_id = settings.livekit_outbound_trunk_ids.get(provider)
    if not trunk_id:
        logger.warning(
            "OUTBOUND_TRUNK_NOT_CONFIGURED provider=%s number=%s — using the default trunk, which "
            "the carrier will likely reject for a number it doesn't own. Set LIVEKIT_OUTBOUND_TRUNK_IDS.",
            provider, number,
        )
    return trunk_id or None


async def _update_outbound_trunk_numbers(provider: str | None, number: str, *, add: bool) -> str | None:
    """Adds/removes `number` on the carrier's LiveKit OUTBOUND trunk using a list *delta* (ListUpdate
    add/remove), never a replace — so it can't clobber numbers that are already on the trunk (the
    deprecated update_sip_outbound_trunk_fields(numbers=[...]) would). Returns None if there's nothing
    to do or it worked, otherwise a short message for the user."""
    trunk_id = settings.livekit_outbound_trunk_ids.get(provider or "")
    if not trunk_id:
        return None  # no LiveKit outbound trunk configured for this carrier — nothing to keep in sync
    lk_api = None
    try:
        lk_api = build_lk_api()
        delta = api.ListUpdate(add=[number]) if add else api.ListUpdate(remove=[number])
        # livekit-api 1.2.1: update_outbound_trunk_fields(trunk_id, numbers=ListUpdate) sends only the add/remove delta.
        # (update_sip_outbound_trunk takes (trunk_id, full trunk info) = a replace; calling it with one request object
        # raised TypeError on every call, which is what the "Saved, but: Couldn't add it ... (TypeError)" warning was.)
        await lk_api.sip.update_outbound_trunk_fields(trunk_id, numbers=delta)
        logger.info("LIVEKIT_OUTBOUND_TRUNK_NUMBER_%s number=%s trunk_id=%s", "ADDED" if add else "REMOVED", number, trunk_id)
        return None
    except Exception as e:
        logger.exception("LIVEKIT_OUTBOUND_TRUNK_NUMBER_UPDATE_FAILED add=%s number=%s trunk_id=%s", add, number, trunk_id)
        return (
            f"Couldn't {'add it to' if add else 'remove it from'} the LiveKit outbound trunk automatically "
            f"({type(e).__name__}). {'Add' if add else 'Remove'} {number} {'to' if add else 'from'} that trunk's numbers in LiveKit."
        )
    finally:
        if lk_api is not None:
            await lk_api.aclose()


async def register_outbound_number(provider: str | None, number: str) -> str | None:
    """Makes a number bought through the app usable for outbound calls with no trip to the LiveKit
    dashboard: adds it to its carrier's outbound trunk (LIVEKIT_OUTBOUND_TRUNK_IDS). Returns a warning
    string on failure — callers surface it but never undo the purchase, since the number is already
    paid for and saved."""
    return await _update_outbound_trunk_numbers(provider, number, add=True)


async def unregister_outbound_number(provider: str | None, number: str) -> None:
    """Best-effort mirror of register_outbound_number when a number is deleted; never raises."""
    await _update_outbound_trunk_numbers(provider, number, add=False)


def inbound_number_forms(number: str) -> list[str]:
    """Every way a carrier may present the dialled number, so the LiveKit inbound trunk matches whichever arrives:
    "+918064269926", "918064269926" (no plus) and the national form "08064269926" / "8064269926"."""
    from app.services.dial_codes import dial_code_of

    plus = "+" + (number or "").lstrip("+")
    digits = plus[1:]
    forms = [plus, digits]
    code = dial_code_of(plus)
    if code and digits.startswith(code) and len(digits) > len(code):
        national = digits[len(code):]
        forms += [national, "0" + national]
    return list(dict.fromkeys(forms))


async def _remove_stale_inbound_for_number(lk_api, number: str) -> None:
    """Deletes inbound trunks that already carry this number (and the dispatch rules using them) before a fresh one is made.
    An earlier attempt may have created them in LiveKit without our database ever recording their ids (the request failed
    after LiveKit was set up); a second trunk for the same number would conflict with, or be shadowed by, the stale one.
    Best-effort: a failure here is logged and provisioning carries on."""
    try:
        forms = set(inbound_number_forms(number))
        trunks = await lk_api.sip.list_sip_inbound_trunk(api.ListSIPInboundTrunkRequest())
        stale = [t.sip_trunk_id for t in trunks.items if forms & set(t.numbers)]
        if not stale:
            return
        rules = await lk_api.sip.list_sip_dispatch_rule(api.ListSIPDispatchRuleRequest())
        for r in rules.items:
            if set(r.trunk_ids) & set(stale):
                await lk_api.sip.delete_sip_dispatch_rule(api.DeleteSIPDispatchRuleRequest(sip_dispatch_rule_id=r.sip_dispatch_rule_id))
        for trunk_id in stale:
            await lk_api.sip.delete_sip_trunk(api.DeleteSIPTrunkRequest(sip_trunk_id=trunk_id))
        logger.warning("LIVEKIT_INBOUND_STALE_REMOVED number=%s trunks=%s", number, stale)
    except Exception:
        logger.exception("LIVEKIT_INBOUND_STALE_CHECK_FAILED number=%s", number)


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
        await _remove_stale_inbound_for_number(lk_api, number)
        trunk = await lk_api.sip.create_sip_inbound_trunk(
            api.CreateSIPInboundTrunkRequest(
                trunk=api.SIPInboundTrunkInfo(
                    name=label or f"omnibound-inbound-{number}",
                    numbers=inbound_number_forms(number),
                )
            )
        )
        logger.info(
            "LIVEKIT_INBOUND_TRUNK_CREATED number=%s forms=%s trunk_id=%s",
            number, inbound_number_forms(number), trunk.sip_trunk_id,
        )

        try:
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
        except Exception:
            try:  # a trunk with no dispatch rule can never route a call; do not leave it behind
                await lk_api.sip.delete_sip_trunk(api.DeleteSIPTrunkRequest(sip_trunk_id=trunk.sip_trunk_id))
            except Exception:
                logger.exception("LIVEKIT_INBOUND_TRUNK_CLEANUP_FAILED trunk_id=%s", trunk.sip_trunk_id)
            raise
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
