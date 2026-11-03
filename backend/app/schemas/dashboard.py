from app.schemas.base import CamelModel


class DashboardKpis(CamelModel):
    total_calls: int
    total_billed_duration_min: float
    total_contacts_created: int
    success_rate: float

    dials: int
    connects: int
    connect_rate: float
    voicemails: int

    outreaches: int
    reached: int
    reach_rate: float
    qualified_leads: int

    received: int
    answered: int
    answer_rate: float
    missed: int


class CallVolumePoint(CamelModel):
    time: str
    inbound: int
    outbound: int


class CallVolumeResponse(CamelModel):
    data: list[CallVolumePoint]


class DailyTrendPoint(CamelModel):
    date: str  # ISO "YYYY-MM-DD", IST calendar day
    total_calls: int
    connected_calls: int
    qualified_leads: int


class DailyTrendResponse(CamelModel):
    data: list[DailyTrendPoint]
    # "day" | "week" | "month" — what each point's `date` (the bucket's first IST calendar day)
    # actually covers. Wide ranges (e.g. All Time) are rolled up so the chart stays readable.
    granularity: str = "day"


class NotificationItem(CamelModel):
    id: str
    type: str  # "qualified_lead" | "failed_call"
    title: str
    detail: str
    time: str  # ISO 8601 timestamp (call.started_at)
    severity: str  # "High" | "Medium" | "Low"


class NotificationsResponse(CamelModel):
    data: list[NotificationItem]
    server_time: str  # ISO 8601 — the client stores this as its next poll's `since`, not its own clock


class AgentLeaderboardItem(CamelModel):
    agent_id: str
    agent_name: str
    dials: int
    connects: int
    connect_rate: float
    qualified_leads: int


class AgentLeaderboardResponse(CamelModel):
    data: list[AgentLeaderboardItem]


class AlertItem(CamelModel):
    id: str
    title: str
    detail: str
    severity: str  # "High" | "Medium" | "Low"


class FailedCallRateAlertResponse(CamelModel):
    alert: AlertItem | None


class LanguageShareItem(CamelModel):
    language: str  # Agent.primary_language, or "" for calls by agents with no language set
    calls: int
    pct: float


class LanguageDistributionResponse(CamelModel):
    data: list[LanguageShareItem]
    total_calls: int


class DashboardAlert(CamelModel):
    id: str
    code: str  # failed_rate_recent | failed_rate_day | no_answer_rate | low_connect_agent | eval_failures | qualified_leads
    severity: str  # "High" | "Medium" | "Low"
    title: str  # English fallback — the client translates by `code` + `params`
    detail: str
    time: str  # ISO 8601 — the newest call that contributed to this alert
    params: dict[str, str | int | float] = {}


class DashboardAlertsResponse(CamelModel):
    data: list[DashboardAlert]


class CountryVolumeItem(CamelModel):
    country: str
    calls: int
    success_rate: float
    answered: int
    dropped: int
    qualified_lead: int
    follow_up_needed: int
    voicemail: int
    not_interested: int


class CountryVolumeResponse(CamelModel):
    countries: list[CountryVolumeItem]
