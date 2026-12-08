import uuid
from datetime import datetime

from pydantic import Field, field_validator

from app.schemas.base import CamelModel
from app.services.auth import MAX_PASSWORD_LENGTH, ROLE_LABELS, normalize_email, requires_password_change


class RegisterRequest(CamelModel):
    """Company sign-up: the company, and the person who becomes its first Admin. There is no password: the Super Admin
    sets the first one after verifying the company."""

    company_name: str = Field(min_length=2, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(max_length=254)
    gstin: str | None = Field(default=None, max_length=40)  # optional; format-checked in the service

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return normalize_email(v)


class RegisterResponse(CamelModel):
    """The company is created but cannot be used yet: no login tokens are issued."""

    status: str  # the tenant's status: "onboarding" (shown as "On verification")
    company: str
    message: str


class LoginRequest(CamelModel):
    tenant: str = Field(min_length=1, max_length=120)  # the company's name (or slug)
    email: str = Field(max_length=254)
    password: str = Field(max_length=MAX_PASSWORD_LENGTH)

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return normalize_email(v)


class RefreshRequest(CamelModel):
    refresh_token: str


class UpdateProfileRequest(CamelModel):
    name: str = Field(min_length=1, max_length=120)


class ChangePasswordRequest(CamelModel):
    current_password: str = Field(max_length=MAX_PASSWORD_LENGTH)
    new_password: str = Field(max_length=MAX_PASSWORD_LENGTH)


class ForgotPasswordRequest(CamelModel):
    email: str = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return normalize_email(v)


class ResetPasswordRequest(CamelModel):
    token: str = Field(min_length=1, max_length=2048)
    new_password: str = Field(max_length=MAX_PASSWORD_LENGTH)


class ConsentOut(CamelModel):
    """Where this person stands on the business-user agreement."""

    enabled: bool  # False only while the database update for consent hasn't been applied (nothing is enforced then)
    accepted: bool  # accepted the current version and has not withdrawn
    version: str  # the version that has to be accepted right now
    accepted_at: datetime | None = None
    withdrawn_at: datetime | None = None
    organisation_name: str | None = None  # from the last acceptance
    designation: str | None = None
    # True: not signed by this person, covered by their organisation's Admin having accepted it (a User added by an Admin)
    covered_by_organisation: bool = False
    # True: a User who is not covered; the company's Admin has to accept the agreement before this person can use the app
    waiting_for_admin: bool = False


class ConsentRequest(CamelModel):
    organisation_name: str = Field(max_length=200)
    designation: str = Field(max_length=120)
    agree: bool


class TenantOut(CamelModel):
    id: uuid.UUID
    name: str
    slug: str


class UserOut(CamelModel):
    id: uuid.UUID
    email: str
    name: str
    avatar_url: str | None = None
    role: str
    role_label: str
    tenant: TenantOut
    pages: list[str]  # the page keys this person may open (an Admin: all of them)
    # What they may do on each sub-page: {"agent_studio.tools": "view" | "edit"}. A missing sub-page means No access.
    access: dict[str, str] = {}
    # What the platform switched on for this person's company: {sub_page_key: "view" | "edit"}. The ceiling for everyone in it.
    # Empty = the company has no pages (nobody can open anything, not even Settings).
    company_access: dict[str, str] = {}
    # The tabs and buttons the platform lowered to View for this person's company (keys such as "agent_studio.agents.tab.voice_models").
    # Everyone in the company, the Admin included, may only look at them. The server refuses a change; this only decides what to show.
    company_caps: list[str] = []
    is_active: bool
    subscribed: bool
    email_verified: bool
    has_password: bool
    providers: list[str]  # external logins linked to this account, e.g. ["google"]
    last_login_at: datetime | None = None
    created_at: datetime
    consent: ConsentOut | None = None
    # True for an Admin who has never completed a login (their first password was assigned by the Super Admin,
    # over email): the frontend shows a mandatory "change your password" screen instead of the app until this
    # clears. See app/services/auth.py::requires_password_change.
    must_change_password: bool = False


class AuthResponse(CamelModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int  # access token lifetime in seconds
    user: UserOut


def user_out(
    user, providers: list[str], consent=None, *, tenant, pages: list[str], access: dict[str, str] | None = None, company_access: dict[str, str] | None = None,
    company_caps: list[str] | None = None,
) -> UserOut:
    """`consent` is a services.consent.ConsentState (duck-typed here, so the schemas don't import the services)."""
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        avatar_url=user.avatar_url,
        role=user.role,
        role_label=ROLE_LABELS.get(user.role, user.role),
        tenant=TenantOut(id=tenant.id, name=tenant.name, slug=tenant.slug),
        pages=pages,
        access=access or {},
        company_access=company_access or {},
        company_caps=sorted(company_caps or []),
        is_active=user.is_active,
        subscribed=user.subscribed,
        email_verified=user.email_verified_at is not None,
        has_password=user.password_hash is not None,
        providers=providers,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        must_change_password=requires_password_change(user),
        consent=ConsentOut(
            enabled=consent.enabled,
            accepted=consent.accepted,
            version=consent.version,
            accepted_at=consent.accepted_at,
            withdrawn_at=consent.withdrawn_at,
            organisation_name=consent.organisation_name,
            designation=consent.designation,
            covered_by_organisation=getattr(consent, "covered_by_organisation", False),
            waiting_for_admin=getattr(consent, "waiting_for_admin", False),
        )
        if consent is not None
        else None,
    )
