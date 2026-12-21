import uuid
from datetime import datetime
from typing import Literal

from pydantic import field_validator

from app.schemas.base import CamelModel
from app.services.call_context import clean_custom_fields


def _validate_custom_fields(value):
    """Strict on input: a bad field name is a 422 the user can fix, not a silent drop."""
    return None if value is None else clean_custom_fields(value, strict=True)


class ContactBase(CamelModel):
    name: str
    phone: str
    email: str | None = None
    source: str | None = None
    tags: list[str] = []
    dnd_status: Literal["clear", "flagged"] = "clear"
    consent_status: Literal["captured", "pending"] = "pending"
    client: str | None = None
    # Free-form per-person values (e.g. {"caller_whatsapp_no": "919876543210"}) usable in an agent prompt as
    # {{context.caller_whatsapp_no}} and sent to n8n Tools as callContext.custom.
    custom_fields: dict[str, str] = {}


class ContactCreate(ContactBase):
    _clean_custom_fields = field_validator("custom_fields", mode="before")(_validate_custom_fields)


class ContactUpdate(CamelModel):
    name: str | None = None
    phone: str | None = None
    email: str | None = None
    source: str | None = None
    tags: list[str] | None = None
    dnd_status: Literal["clear", "flagged"] | None = None
    consent_status: Literal["captured", "pending"] | None = None
    client: str | None = None
    custom_fields: dict[str, str] | None = None

    _clean_custom_fields = field_validator("custom_fields", mode="before")(_validate_custom_fields)


class ContactOut(ContactBase):
    id: uuid.UUID
    consent_captured_at: datetime | None
    created_at: datetime
    updated_at: datetime
    last_call_at: datetime | None = None
    last_call_disposition: str | None = None
    deleted_at: datetime | None = None


class ContactListResponse(CamelModel):
    contacts: list[ContactOut]
    total: int
    page: int
    page_size: int


class ContactDeleteRequest(CamelModel):
    reason: str | None = None
