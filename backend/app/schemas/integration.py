import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class IntegrationHeader(CamelModel):
    key: str
    value: str


class IntegrationCreate(CamelModel):
    name: str
    url: str
    headers: list[IntegrationHeader] = []
    agent_ids: list[uuid.UUID] = []


class IntegrationUpdate(CamelModel):
    name: str | None = None
    url: str | None = None
    headers: list[IntegrationHeader] | None = None
    agent_ids: list[uuid.UUID] | None = None


class IntegrationOut(CamelModel):
    id: uuid.UUID
    name: str
    url: str
    headers: list[IntegrationHeader]
    agent_ids: list[uuid.UUID]
    agent_names: list[str]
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
