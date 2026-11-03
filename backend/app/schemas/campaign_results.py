import uuid
from datetime import datetime

from pydantic import Field

from app.schemas.base import CamelModel


class FunnelStep(CamelModel):
    key: str
    label: str
    count: int
    # share of the previous step (null for the first step or when the previous step is 0)
    pct_of_previous: int | None = None


class TimeBucket(CamelModel):
    bucket: int  # hour 0-23, or ISO weekday 1-7 (Mon=1)
    dialed: int
    answered: int
    hot: int
    answer_rate_pct: int


class LeadRow(CamelModel):
    call_id: uuid.UUID
    name: str | None
    phone: str | None
    temperature: str
    reason: str | None
    source: str | None
    converted: bool
    called_at: datetime


class CampaignResults(CamelModel):
    campaign_id: uuid.UUID
    name: str
    status: str
    agent_name: str | None
    contacts_total: int
    dialed: int
    in_flight: int
    answered: int
    conversations: int
    hot: int
    warm: int
    cold: int
    unscored: int
    converted: int
    answer_rate_pct: int
    conversation_rate_pct: int
    hot_rate_pct: int  # hot / answered
    warm_or_hot_rate_pct: int  # (hot + warm) / answered
    converted_rate_pct: int  # converted / answered
    avg_call_seconds: int
    # false below ~30 answered calls: too few to compare campaigns fairly
    enough_data: bool
    funnel: list[FunnelStep]
    by_hour: list[TimeBucket]
    by_weekday: list[TimeBucket]
    leads: list[LeadRow]
    timezone: str
    lead_rubric: str | None = None


class CampaignResultsList(CamelModel):
    items: list[CampaignResults]
    min_answered_for_ranking: int


class LeadUpdate(CamelModel):
    """A person's override. `temperature` hot/warm/cold; `converted` marks (or unmarks) a real sale/booking."""

    temperature: str | None = Field(default=None, pattern="^(hot|warm|cold)$")
    reason: str | None = Field(default=None, max_length=240)
    converted: bool | None = None


class LeadRubricUpdate(CamelModel):
    lead_rubric: str | None = Field(default=None, max_length=2000)


class ScoreLeadsResult(CamelModel):
    eligible: int
    scored: int
    failed: int
    remaining: int
