import uuid
from datetime import datetime

from pydantic import Field, field_validator

from app.schemas.base import CamelModel
from app.services.auth import MAX_PASSWORD_LENGTH, ROLE_LABELS, normalize_email


class RegisterRequest(CamelModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(max_length=254)
    password: str = Field(max_length=MAX_PASSWORD_LENGTH)

    @field_validator("email")
    @classmethod
    def _norm(cls, v: str) -> str:
        return normalize_email(v)


class LoginRequest(CamelModel):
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


class UserOut(CamelModel):
    id: uuid.UUID
    email: str
    name: str
    avatar_url: str | None = None
    role: str
    role_label: str
    is_active: bool
    email_verified: bool
    has_password: bool
    providers: list[str]  # external logins linked to this account, e.g. ["google"]
    last_login_at: datetime | None = None
    created_at: datetime


class AuthResponse(CamelModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int  # access token lifetime in seconds
    user: UserOut


def user_out(user, providers: list[str]) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        name=user.name,
        avatar_url=user.avatar_url,
        role=user.role,
        role_label=ROLE_LABELS.get(user.role, user.role),
        is_active=user.is_active,
        email_verified=user.email_verified_at is not None,
        has_password=user.password_hash is not None,
        providers=providers,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )
