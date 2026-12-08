import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.base import CamelModel

Temperature = Literal["hot", "warm", "cold"]
Stage = Literal["new", "contacted", "interested", "follow_up", "won", "lost"]


class LeadOut(CamelModel):
    id: uuid.UUID
    name: str
    phone: str
    email: str | None
    temperature: Temperature | None
    temperature_source: str | None
    temperature_reason: str | None
    stage: Stage
    lost_reason: str | None
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    next_follow_up_at: datetime | None
    follow_up_attempts: int
    last_campaign_id: uuid.UUID | None
    last_campaign_name: str | None
    last_call_id: uuid.UUID | None
    last_contacted_at: datetime | None
    converted_at: datetime | None
    created_at: datetime
    updated_at: datetime


class LeadList(CamelModel):
    items: list[LeadOut]
    total: int
    page: int
    page_size: int


class LeadSummary(CamelModel):
    total: int
    hot: int
    warm: int
    cold: int
    unrated: int
    due: int  # open leads whose follow-up date has come
    by_stage: dict[str, int]


class LeadActivityOut(CamelModel):
    id: uuid.UUID
    kind: str
    actor_user_id: uuid.UUID | None
    actor_name: str | None  # empty when the system did it
    body: str | None
    detail: dict | None
    created_at: datetime


class LeadCallOut(CamelModel):
    id: uuid.UUID
    campaign_id: uuid.UUID | None
    started_at: datetime
    duration_sec: int | None
    disposition: str
    lead_temperature: str | None
    lead_reason: str | None


class LeadDetail(CamelModel):
    lead: LeadOut
    activities: list[LeadActivityOut]
    calls: list[LeadCallOut]


class LeadUpdate(CamelModel):
    """Only the fields that are sent change. `owner_user_id: null` removes the owner; `next_follow_up_at: null` clears the date."""

    stage: Stage | None = None
    lost_reason: str | None = Field(default=None, max_length=240)
    temperature: Temperature | None = None
    temperature_reason: str | None = Field(default=None, max_length=240)
    owner_user_id: uuid.UUID | None = None
    next_follow_up_at: datetime | None = None


class LeadNoteCreate(CamelModel):
    body: str = Field(min_length=1, max_length=2000)


class FollowUpCallResult(CamelModel):
    queued: bool
    message: str
    lead: LeadOut
