import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class ScheduleCallsRequest(CamelModel):
    contact_ids: list[uuid.UUID]
    agent_id: uuid.UUID | None = None
    immediate: bool = True
    scheduled_at: datetime | None = None  # required when immediate=False


class ScheduledCallResult(CamelModel):
    contact_id: uuid.UUID | None = None
    status: str  # "placed" | "scheduled" | "queued" | "failed"
    # "queued": an immediate call that couldn't get a free concurrent-call slot right away — it's
    # been converted into a pending ScheduledCall row instead, and the scheduler poller will dial
    # it automatically once a slot frees up (see routers/scheduled_calls.py).
    call_id: uuid.UUID | None = None
    scheduled_call_id: uuid.UUID | None = None
    error: str | None = None


class ScheduleCallsResponse(CamelModel):
    results: list[ScheduledCallResult]


class ScheduledCallOut(CamelModel):
    id: uuid.UUID
    contact_id: uuid.UUID | None
    agent_id: uuid.UUID | None
    phone: str
    scheduled_at: datetime
    status: str
    call_id: uuid.UUID | None
    error: str | None
    created_at: datetime
