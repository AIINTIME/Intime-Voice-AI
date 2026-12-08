import uuid
from datetime import datetime
from typing import Literal

from pydantic import field_validator, model_validator

from app.schemas.base import CamelModel
from app.services.tool_names import normalize_param_name_for_save, normalize_tool_name_for_save

ToolParameterType = Literal["string", "number", "boolean"]


def _clean_parameters(parameters):
    """On save only (never on read, so Tools saved before this still load): make parameter names valid for the LLM API
    ("WhatsApp No" -> "WhatsApp_No") and refuse two parameters that would end up with the same name."""
    if parameters is None:
        return None
    seen: set[str] = set()
    for p in parameters:
        p.name = normalize_param_name_for_save(p.name)
        if p.name in seen:
            raise ValueError(f"Two parameters would both be called '{p.name}'. Give each parameter its own name.")
        seen.add(p.name)
    return parameters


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
    # H19 tool guard: true = changes something real, so the agent needs the caller's yes first. Left out, it follows the method:
    # a GET is a lookup (false), anything else changes something (true).
    requires_confirmation: bool | None = None

    @model_validator(mode="after")
    def _default_requires_confirmation(self):
        if self.requires_confirmation is None:
            self.requires_confirmation = self.http_method != "GET"
        return self


class ToolCreate(ToolBase):
    # A Tool's name is what the AI model calls it, and model APIs reject spaces and most punctuation (the agent then goes
    # silent), so "Send WhatsApp Invite" is saved as "send_whatsapp_invite". Reads are not touched.
    @field_validator("name")
    @classmethod
    def _normalize_name(cls, value: str) -> str:
        return normalize_tool_name_for_save(value)

    @field_validator("parameters")
    @classmethod
    def _normalize_parameters(cls, value):
        return _clean_parameters(value)


class ToolUpdate(CamelModel):
    name: str | None = None
    description: str | None = None
    http_method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"] | None = None
    url: str | None = None
    headers: list[KeyValuePair] | None = None
    parameters: list[ToolParameter] | None = None
    timeout_ms: int | None = None
    requires_confirmation: bool | None = None

    @field_validator("name")
    @classmethod
    def _normalize_name(cls, value: str | None) -> str | None:
        return None if value is None else normalize_tool_name_for_save(value)

    @field_validator("parameters")
    @classmethod
    def _normalize_parameters(cls, value):
        return _clean_parameters(value)


class ToolOut(ToolBase):
    id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    # Set only for a tool in the Deleted tools view (when it was moved there).
    deleted_at: datetime | None = None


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
