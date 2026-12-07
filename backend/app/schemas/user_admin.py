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
    pages: list[str]  # the page keys that have at least one sub-page open for this person (an Admin: all of them)
    access: dict[str, str] = {}  # {sub_page_key: "view" | "edit"} (an Admin: every sub-page at edit)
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
    pages: list[str] = Field(default_factory=list)  # older form: pages, each at edit
    access: dict[str, str] | None = None  # {sub_page_key or page_key: "view" | "edit"}; used instead of `pages` when given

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
    """Either `access` ({sub_page_key or page_key: "view" | "edit"}) or the older `pages` (each at edit). `access` wins."""

    pages: list[str] | None = None
    access: dict[str, str] | None = None


class PagesOut(CamelModel):
    pages: list[str]  # page keys with at least one sub-page open
    available: list[str]  # every page an Admin may switch on for a User
    access: dict[str, str] = {}  # {sub_page_key: "view" | "edit"}
    available_sub_pages: list[str] = []  # every sub-page an Admin may give a User


class SubPageDefOut(CamelModel):
    key: str
    name: str
    admin_only: bool  # only an Admin can use it; it cannot be given to a User
    server_enforced: bool  # False: the screen is mock or local only, so the permission only shows or hides it
    company_level: str | None = None  # what the platform switched on for THIS company: "view", "edit" or None (not enabled)


class PageDefOut(CamelModel):
    key: str
    name: str
    admin_only: bool
    company_level: str | None = None  # the best level among the page's sub-pages for THIS company; None = the page is not enabled
    sub_pages: list[SubPageDefOut]


class AccessCatalogueOut(CamelModel):
    """The pages and sub-pages an Admin can give access to (backend/app/models/catalogue.py)."""

    pages: list[PageDefOut]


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
    # The domain(s) a User's email must be at (the company's Admins' domains). Empty: no rule, any address may be added.
    email_domains: list[str] = []
