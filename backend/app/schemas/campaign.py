import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.base import CamelModel

DEFAULT_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"]


class CampaignCounters(CamelModel):
    total: int
    pending: int
    dialing: int
    completed: int
    failed: int
    skipped: int
    attempted: int
    dial_attempts: int
    progress_pct: int
    connect_rate_pct: int


class CsvRow(CamelModel):
    """One person from an uploaded CSV (kept only inside the campaign)."""

    name: str | None = Field(default=None, max_length=150)
    phone: str = Field(max_length=40)
    email: str | None = Field(default=None, max_length=200)
    tags: list[str] = []
    # Extra CSV columns -> {{context.<key>}} for this person (cleaned again on the server, never trusted from the browser)
    custom_fields: dict[str, str] = {}
    dnd: bool = False  # preview only: this number matches a saved Do-Not-Disturb contact (the server re-checks on create)


class CsvInvalidRow(CamelModel):
    row: int
    phone: str | None
    error: str


class CsvPreview(CamelModel):
    total_rows: int
    rows: list[CsvRow]
    invalid: list[CsvInvalidRow]
    duplicates: int
    dnd_matches: int
    tags: list[str]


class CampaignOut(CamelModel):
    id: uuid.UUID
    name: str
    agent_id: uuid.UUID | None  # empty once the agent was deleted for good: agent_name then reads "Deleted agent"
    agent_name: str | None
    status: str
    client: str | None
    audience_source: str
    audience_tags: list[str]
    skip_dnd: bool
    require_consent: bool
    lead_rubric: str | None = None
    start_at: datetime | None
    window_days: list[str]
    window_start: str
    window_end: str
    timezone: str
    max_concurrency: int
    max_attempts: int
    retry_delay_minutes: int
    auto_follow_up: bool = False
    follow_up_delay_hours: int = 24
    max_follow_ups: int = 2
    created_by: str
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    window_open_now: bool
    counters: CampaignCounters


class CampaignList(CamelModel):
    campaigns: list[CampaignOut]


class CampaignCreate(CamelModel):
    name: str = Field(min_length=1, max_length=150)
    agent_id: uuid.UUID
    client: str | None = Field(default=None, max_length=100)
    audience_source: Literal["contacts", "csv"] = "contacts"
    audience_tags: list[str] = []
    # Only for audience_source="csv": the people from the checked CSV (re-validated on the server) and the country
    # their numbers were checked against. Rows are kept inside the campaign only - never added to Contacts.
    csv_rows: list[CsvRow] = Field(default=[], max_length=20000)
    csv_country: str | None = Field(default=None, max_length=4)
    skip_dnd: bool = True
    require_consent: bool = False
    window_days: list[str] = DEFAULT_DAYS
    window_start: str = "09:00"
    window_end: str = "21:00"
    timezone: str = "Asia/Kolkata"
    max_concurrency: int = 1
    max_attempts: int = 2
    retry_delay_minutes: int = 60
    # Automatic follow-up of hot and warm leads. Off unless a person turns it on (that is the approval).
    auto_follow_up: bool = False
    follow_up_delay_hours: int = 24
    max_follow_ups: int = 2
    created_by: str = Field(default="Admin", max_length=100)


class CampaignUpdate(CamelModel):
    """Only while draft or paused. Audience fields are fixed once the contact list has been built."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    window_days: list[str] | None = None
    window_start: str | None = None
    window_end: str | None = None
    timezone: str | None = None
    max_concurrency: int | None = None
    max_attempts: int | None = None
    retry_delay_minutes: int | None = None
    auto_follow_up: bool | None = None
    follow_up_delay_hours: int | None = None
    max_follow_ups: int | None = None


class LaunchRequest(CamelModel):
    """Omit start_at (or send a past time) to start now; a future time schedules it."""

    start_at: datetime | None = None


class AudiencePreviewRequest(CamelModel):
    client: str | None = None
    audience_tags: list[str] = []
    skip_dnd: bool = True
    require_consent: bool = False


class AudiencePreviewSkipped(CamelModel):
    dnd: int
    no_consent: int
    no_phone: int


class AudiencePreview(CamelModel):
    matching: int
    dialable: int
    duplicates: int
    skipped: AudiencePreviewSkipped


class CampaignContactOut(CamelModel):
    id: uuid.UUID
    contact_id: uuid.UUID | None
    name: str
    phone: str
    email: str | None
    tags: list[str]
    status: str
    attempts: int
    last_attempt_at: datetime | None
    last_call_id: uuid.UUID | None
    last_disposition: str | None
    skip_reason: str | None


class CampaignContactList(CamelModel):
    contacts: list[CampaignContactOut]
    total: int


class CampaignOptions(CamelModel):
    """What the wizard can offer: real clients/tags from Contacts, and the server's hard limits."""

    clients: list[str]
    tags: list[str]
    max_concurrency: int
    earliest_hour: int
    latest_hour: int
