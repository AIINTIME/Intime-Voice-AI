import uuid
from datetime import datetime
from typing import Literal

from app.schemas.base import CamelModel


class ContactBase(CamelModel):
    name: str
    phone: str
    email: str | None = None
    source: str | None = None
    tags: list[str] = []
    dnd_status: Literal["clear", "flagged"] = "clear"
    consent_status: Literal["captured", "pending"] = "pending"
    client: str | None = None


class ContactCreate(ContactBase):
    pass


class ContactUpdate(CamelModel):
    name: str | None = None
    phone: str | None = None
    email: str | None = None
    source: str | None = None
    tags: list[str] | None = None
    dnd_status: Literal["clear", "flagged"] | None = None
    consent_status: Literal["captured", "pending"] | None = None
    client: str | None = None


class ContactOut(ContactBase):
    id: uuid.UUID
    consent_captured_at: datetime | None
    created_at: datetime
    updated_at: datetime
    last_call_at: datetime | None = None
    last_call_disposition: str | None = None


class ContactListResponse(CamelModel):
    contacts: list[ContactOut]
    total: int
    page: int
    page_size: int


class ContactDeleteRequest(CamelModel):
    reason: str | None = None
