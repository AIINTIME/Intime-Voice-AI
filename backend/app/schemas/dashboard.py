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
