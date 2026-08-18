import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class ScheduleCallsRequest(CamelModel):
    contact_ids: list[uuid.UUID]
    agent_id: uuid.UUID | None = None
    immediate: bool = True
    scheduled_at: datetime | None = None  # required when immediate=False


class ScheduledCallResult(CamelModel):
    contact_id: uuid.UUID
    status: str  # "placed" | "scheduled" | "failed"
    call_id: uuid.UUID | None = None
    scheduled_call_id: uuid.UUID | None = None
    error: str | None = None


class ScheduleCallsResponse(CamelModel):
    results: list[ScheduledCallResult]


class ScheduledCallOut(CamelModel):
    id: uuid.UUID
    contact_id: uuid.UUID
    agent_id: uuid.UUID | None
    phone: str
    scheduled_at: datetime
    status: str
    call_id: uuid.UUID | None
    error: str | None
    created_at: datetime
