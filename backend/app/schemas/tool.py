import uuid
from datetime import datetime
from typing import Literal

from app.schemas.base import CamelModel

ToolParameterType = Literal["string", "number", "boolean"]


class ToolParameter(CamelModel):
    name: str
    type: ToolParameterType = "string"
    description: str = ""
    required: bool = True


class KeyValuePair(CamelModel):
    key: str
    value: str


class ToolBase(CamelModel):
    name: str
    description: str = ""
    http_method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"] = "POST"
    url: str
    headers: list[KeyValuePair] = []
    parameters: list[ToolParameter] = []
    timeout_ms: int = 10000


class ToolCreate(ToolBase):
    pass


class ToolUpdate(CamelModel):
    name: str | None = None
    description: str | None = None
    http_method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"] | None = None
    url: str | None = None
    headers: list[KeyValuePair] | None = None
    parameters: list[ToolParameter] | None = None
    timeout_ms: int | None = None


class ToolOut(ToolBase):
    id: uuid.UUID
    created_at: datetime
    updated_at: datetime


class ToolListResponse(CamelModel):
    tools: list[ToolOut]


class ToolTestRequest(CamelModel):
    arguments: dict[str, object] = {}


class ToolTestResponse(CamelModel):
    ok: bool
    status: int | None = None
    latency_ms: int
    body: str = ""
    error: str | None = None
