import uuid
from datetime import datetime

from pydantic import Field, field_validator

from app.schemas.base import CamelModel
from app.services.auth import MAX_PASSWORD_LENGTH, normalize_email


class TeamMemberOut(CamelModel):
    """One person of the Admin's own tenant, as the Users & Access screen shows them."""

    id: uuid.UUID
    email: str
    name: str
    role: str
    role_label: str
    is_active: bool
    pages: list[str]  # the page keys switched on for this person (an Admin: all of them)
    assigned_count: int  # records assigned to them (a User only)
    last_login_at: datetime | None = None
    created_at: datetime


class TeamMemberListResponse(CamelModel):
    users: list[TeamMemberOut]


class TeamMemberCreate(CamelModel):
    """A new User for this tenant. Always role `user`, no pages and no records until the Admin grants them."""

    name: str = Field(min_length=1, max_length=120)
    email: str = Field(max_length=254)
    password: str = Field(max_length=MAX_PASSWORD_LENGTH)
    pages: list[str] = Field(default_factory=list)

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return normalize_email(v)


class TeamMemberUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    is_active: bool | None = None


class PasswordReset(CamelModel):
    password: str = Field(max_length=MAX_PASSWORD_LENGTH)


class PagesBody(CamelModel):
    pages: list[str]


class PagesOut(CamelModel):
    pages: list[str]
    available: list[str]  # every page an Admin may switch on for a User


class AssignedRecordOut(CamelModel):
    resource_type: str
    resource_id: uuid.UUID
    label: str


class UserAssignmentsOut(CamelModel):
    assignments: list[AssignedRecordOut]


class RecordOptionOut(CamelModel):
    id: uuid.UUID
    label: str
    assignee_ids: list[uuid.UUID]  # the Users it is assigned to now


class RecordOptionsResponse(CamelModel):
    resource_type: str
    records: list[RecordOptionOut]


class AssigneesBody(CamelModel):
    user_ids: list[uuid.UUID]


class AssigneesOut(CamelModel):
    resource_type: str
    resource_id: uuid.UUID
    user_ids: list[uuid.UUID]


class TenantInfoOut(CamelModel):
    """The Admin's own organisation, for the Organization tab."""

    id: uuid.UUID
    name: str
    slug: str
    status: str
    user_count: int
    admin_count: int
