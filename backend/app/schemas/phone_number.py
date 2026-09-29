import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class PhoneNumberCreate(CamelModel):
    number: str
    label: str | None = None


class PhoneNumberUpdate(CamelModel):
    label: str | None = None
    enabled: bool | None = None


class PhoneNumberOut(CamelModel):
    id: uuid.UUID
    number: str
    label: str | None
    enabled: bool
    created_at: datetime
    updated_at: datetime


class PhoneNumberListResponse(CamelModel):
    numbers: list[PhoneNumberOut]
