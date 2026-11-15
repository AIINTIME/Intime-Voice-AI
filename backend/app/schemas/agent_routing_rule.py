import uuid
from datetime import datetime
from typing import Literal

from app.schemas.base import CamelModel

RoutingDirection = Literal["inbound", "outbound"]


class AgentRoutingRuleCreate(CamelModel):
    agent_id: uuid.UUID
    phone_number_id: uuid.UUID
    direction: RoutingDirection
    enabled: bool = True


class AgentRoutingRuleUpdate(CamelModel):
    agent_id: uuid.UUID | None = None
    phone_number_id: uuid.UUID | None = None
    direction: RoutingDirection | None = None
    enabled: bool | None = None


class AgentRoutingRuleOut(CamelModel):
    id: uuid.UUID
    agent_id: uuid.UUID
    agent_name: str | None = None
    phone_number_id: uuid.UUID
    phone_number: str | None = None
    direction: RoutingDirection
    enabled: bool
    # True once this rule has real LiveKit inbound resources behind it — only ever true for
    # direction="inbound"; an "outbound" rule has nothing to provision, so is never "provisioned"
    # in this sense (it just works the moment it's saved).
    provisioned: bool
    # Set on the response to a save when the rule is saved but a follow-up step (attaching the number to the carrier's
    # trunk, adding it to LiveKit's outbound trunk) could not be confirmed. Never stored.
    warning: str | None = None
    created_at: datetime
    updated_at: datetime


class AgentRoutingRuleListResponse(CamelModel):
    rules: list[AgentRoutingRuleOut]
