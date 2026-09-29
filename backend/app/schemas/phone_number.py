import uuid
from datetime import datetime
from typing import Literal

from app.schemas.base import CamelModel

CallType = Literal["inbound", "outbound", "both"]


class PhoneNumberCreate(CamelModel):
    number: str
    label: str | None = None
    agent_id: uuid.UUID | None = None
    call_type: CallType = "inbound"


class PhoneNumberUpdate(CamelModel):
    label: str | None = None
    agent_id: uuid.UUID | None = None
    enabled: bool | None = None
    call_type: CallType | None = None


class PhoneNumberOut(CamelModel):
    id: uuid.UUID
    number: str
    label: str | None
    agent_id: uuid.UUID | None
    agent_name: str | None = None
    enabled: bool
    call_type: CallType
    # True once this number has real LiveKit SIP resources behind it (an agent is assigned and
    # provisioning succeeded) — the Phone Numbers page's real "is this actually live" signal,
    # not just "does a row exist".
    provisioned: bool
    created_at: datetime
    updated_at: datetime


class PhoneNumberListResponse(CamelModel):
    numbers: list[PhoneNumberOut]
