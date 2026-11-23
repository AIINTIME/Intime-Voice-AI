import uuid
from datetime import datetime

from pydantic import field_validator

from app.schemas.base import CamelModel
from app.services.integration_events import ALL_EVENT_TYPES, EVENT_TYPES


class IntegrationHeader(CamelModel):
    key: str
    value: str


def _check_events(events: list[str] | None) -> list[str] | None:
    if events is None:
        return None
    unknown = [e for e in events if e not in ALL_EVENT_TYPES]
    if unknown:
        raise ValueError(f"Unknown event(s): {', '.join(unknown)}. Supported: {', '.join(ALL_EVENT_TYPES)}")
    return list(dict.fromkeys(events))  # de-duplicated, order kept


class IntegrationCreate(CamelModel):
    name: str
    kind: str = "webhook"  # "webhook" or a connector key (see GET /api/integrations/connector-kinds)
    url: str = ""  # webhook only
    headers: list[IntegrationHeader] = []  # webhook only
    config: dict[str, str] = {}  # connector settings that aren't secret
    secrets: dict[str, str] = {}  # connector credentials — stored encrypted, never returned
    agent_ids: list[uuid.UUID] = []
    enabled: bool = True
    events: list[str] = list(EVENT_TYPES)
    include_transcript: bool = False
    include_recording: bool = False

    _validate_events = field_validator("events")(_check_events)


class IntegrationUpdate(CamelModel):
    name: str | None = None
    url: str | None = None
    headers: list[IntegrationHeader] | None = None
    # Connector fields are merged into what's saved. For `secrets`, a field left out or blank keeps
    # its saved value, so editing never forces re-typing a password.
    config: dict[str, str] | None = None
    secrets: dict[str, str] | None = None
    agent_ids: list[uuid.UUID] | None = None
    enabled: bool | None = None
    events: list[str] | None = None
    include_transcript: bool | None = None
    include_recording: bool | None = None

    _validate_events = field_validator("events")(_check_events)


class IntegrationOut(CamelModel):
    id: uuid.UUID
    name: str
    kind: str
    url: str
    headers: list[IntegrationHeader]
    config: dict[str, str]
    secret_fields_set: list[str]  # which credential fields are saved — their values are never returned
    agent_ids: list[uuid.UUID]
    agent_names: list[str]
    enabled: bool
    events: list[str]
    include_transcript: bool
    include_recording: bool
    signing_secret: str | None
    created_at: datetime
    updated_at: datetime


class IntegrationListResponse(CamelModel):
    integrations: list[IntegrationOut]


class IntegrationTestResponse(CamelModel):
    ok: bool
    status: int | None = None
    latency_ms: int
    body: str = ""
    error: str | None = None


class IntegrationDeliveryOut(CamelModel):
    id: uuid.UUID
    event_type: str
    call_id: uuid.UUID | None
    status: str  # pending | success | failed
    attempts: int
    response_status: int | None
    error: str | None
    detail: str | None  # what a successful delivery did
    next_attempt_at: datetime
    created_at: datetime
    delivered_at: datetime | None


class IntegrationDeliveryListResponse(CamelModel):
    deliveries: list[IntegrationDeliveryOut]
