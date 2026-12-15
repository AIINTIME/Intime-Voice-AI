"""Delete an agent for good (the Recycle bin's "Delete permanently").

What goes with the agent: its versions, its Knowledge Base links, its routing rules (and the carrier inbound resources they own), its
regression scenarios and runs, and the User assignments of it.

What stays, with the agent link set to empty (shown as "Deleted agent"): calls, scheduled calls, campaigns, call usage, the Test Agent
text chats, support tickets that mention it, and the retired agent column of a phone number. Integrations keep their stale agent id: an
id that matches no agent does nothing, while removing it could turn a one-agent integration into an account-wide one.

The caller commits. Everything here is one transaction, except the carrier clean-up, which never blocks the delete (as for a routing rule)."""

import logging
import uuid

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models.access import ResourceAssignment
from app.models.agent import Agent
from app.models.agent_routing_rule import AgentRoutingRule
from app.models.agent_version import AgentVersion
from app.models.call import Call
from app.models.call_usage import CallUsage
from app.models.campaign import Campaign
from app.models.knowledge import AgentKnowledgeBase
from app.models.phone_number import PhoneNumber
from app.models.playground_session import PlaygroundSession
from app.models.regression import RegressionRun, RegressionRunResult, RegressionScenario
from app.models.scheduled_call import ScheduledCall
from app.models.support_ticket import SupportTicket
from app.services.livekit_inbound import deprovision_inbound_number

logger = logging.getLogger("agent_purge")

# History rows that keep existing: (model, column) pairs whose agent link becomes empty.
_KEPT = (
    (Call, "calls"),
    (ScheduledCall, "scheduled_calls"),
    (Campaign, "campaigns"),
    (PlaygroundSession, "test_chats"),
    (CallUsage, "call_usage"),
)


async def purge_agent(db: Session, agent: Agent) -> dict:
    agent_id: uuid.UUID = agent.id
    counts: dict = {}

    rules = list(db.scalars(select(AgentRoutingRule).where(AgentRoutingRule.agent_id == agent_id)).all())
    for rule in rules:
        if rule.livekit_inbound_trunk_id or rule.livekit_dispatch_rule_id:
            try:
                await deprovision_inbound_number(trunk_id=rule.livekit_inbound_trunk_id, dispatch_rule_id=rule.livekit_dispatch_rule_id)
            except Exception:
                logger.exception("AGENT_PURGE_DEPROVISION_FAILED rule=%s", rule.id)  # LiveKit unreachable must not keep the agent alive
        db.delete(rule)
    counts["routing_rules"] = len(rules)

    run_ids = select(RegressionRun.id).where(RegressionRun.agent_id == agent_id)
    db.execute(delete(RegressionRunResult).where(RegressionRunResult.run_id.in_(run_ids)))
    db.execute(delete(RegressionRun).where(RegressionRun.agent_id == agent_id))
    db.execute(delete(RegressionScenario).where(RegressionScenario.agent_id == agent_id))
    counts["versions"] = db.execute(delete(AgentVersion).where(AgentVersion.agent_id == agent_id)).rowcount or 0
    db.execute(delete(AgentKnowledgeBase).where(AgentKnowledgeBase.agent_id == agent_id))
    db.execute(delete(ResourceAssignment).where(ResourceAssignment.resource_type == "agent", ResourceAssignment.resource_id == agent_id))

    for model, key in _KEPT:
        counts["kept_" + key] = db.execute(update(model).where(model.agent_id == agent_id).values(agent_id=None)).rowcount or 0
    db.execute(update(SupportTicket).where(SupportTicket.related_agent_id == agent_id).values(related_agent_id=None))
    db.execute(update(PhoneNumber).where(PhoneNumber.agent_id == agent_id).values(agent_id=None))

    db.flush()
    db.expunge(agent)  # the bulk statements above already made its relationships stale; the row is removed by the statement below
    db.execute(delete(Agent).where(Agent.id == agent_id))
    return counts
