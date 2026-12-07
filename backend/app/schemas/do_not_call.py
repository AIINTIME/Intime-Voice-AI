import uuid
from datetime import datetime
from typing import Literal

from pydantic import ConfigDict, Field

from app.schemas.base import CamelModel


class DoNotCallAdd(CamelModel):
    model_config = ConfigDict(extra="forbid")

    phone: str = Field(min_length=7, max_length=32)
    reason: Literal["requested", "imported", "manual"] = "requested"
    note: str | None = Field(default=None, max_length=500)


class DoNotCallRemove(CamelModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=3, max_length=300)


class DoNotCallOut(CamelModel):
    id: uuid.UUID
    phone: str
    reason: str
    note: str | None = None
    added_at: datetime | None = None
    removed_at: datetime | None = None
    removal_reason: str | None = None


class DoNotCallList(CamelModel):
    items: list[DoNotCallOut]
    total: int
    page: int
    page_size: int
    # The dial gateway mode on this server: off (nothing is checked), shadow (checked and logged only) or enforce.
    gateway_mode: str
