import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin

# The two roles in this application: an Admin runs a tenant, a User is a member of one. (The platform's own Super Admin
# is a separate application and does not exist here.) Stored as plain strings (not a Postgres enum) so adding a role
# later is a one-line constraint change instead of an ALTER TYPE. Keep in sync with ck_users_role and app/services/auth.py.
ROLE_ADMIN = "admin"
ROLE_USER = "user"
ROLES = (ROLE_ADMIN, ROLE_USER)


class User(Base):
    """One person = one row, however they sign in.

    `email` (stored lower-cased, unique) is what makes a person the same account whether they log in with
    a password or with Google: both paths resolve to the row with that email. The password and each
    external login (see AuthIdentity) are just *ways in* to this one row."""

    __tablename__ = "users"
    __table_args__ = (CheckConstraint("role in ('admin', 'user')", name="ck_users_role"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    # The company this person belongs to. Required. (Not the shared TenantMixin only because that one's column is
    # declared after the columns below; the definition is the same.)
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tenants.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    email: Mapped[str] = mapped_column(String, nullable=False, unique=True, index=True)  # always lower-cased
    name: Mapped[str] = mapped_column(String, nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String, nullable=True)
    # NULL for an account that has only ever signed in with an external provider (e.g. Google).
    password_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    role: Mapped[str] = mapped_column(String, nullable=False, server_default=ROLE_USER)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    # Dashboard access switch (originally set by a Super Admin, now by the separate Super Admin application). Off by default.
    subscribed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    # Set once a provider (Google) has vouched that the owner controls this email.
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class AuthIdentity(Base):
    """A login method other than the password, linked to a User ("Sign in with Google", later others).

    `provider_subject` is the provider's own stable id for the person (Google's `sub`) — never the
    email, because emails can change. Looked up by (provider, provider_subject) first; only if that is
    new do we fall back to matching the User by verified email, which is how a Google login lands on the
    same account as the person's email+password one."""

    __tablename__ = "auth_identities"
    __table_args__ = (
        UniqueConstraint("provider", "provider_subject", name="uq_auth_identities_provider_subject"),
        UniqueConstraint("user_id", "provider", name="uq_auth_identities_user_provider"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String, nullable=False)  # "google"
    provider_subject: Mapped[str] = mapped_column(String, nullable=False)
    email: Mapped[str | None] = mapped_column(String, nullable=True)  # the email the provider reported, for reference
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RefreshToken(Base):
    """Server-side record of an issued refresh token (the JWT carries this row's id as its `jti`).

    Having a row is what makes a refresh token revocable (logout, password change) and rotatable: each
    refresh revokes the used row and issues a new one in the same `family_id`. If an already-used token
    is presented again, the whole family is revoked (token theft signal)."""

    __tablename__ = "refresh_tokens"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    family_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    replaced_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String, nullable=True)
    ip: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PasswordResetToken(Base):
    """A one-time, expiring link for self-service password reset (POST /api/auth/forgot-password,
    then /reset-password), emailed via app/services/email_service.py. Only the token's SHA-256 hash
    is stored (same reasoning as an API key, app/services/api_keys.py) — a stolen row can't be
    replayed to reset anyone's password; the raw token exists only in the email itself."""

    __tablename__ = "password_reset_tokens"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String, nullable=False, unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# The agreement every signed-in person has to accept before using the app ("Corporate / Business User Consent &
# Declaration"). Bump CONSENT_VERSION when its text changes materially: everyone is then asked to accept again.
CONSENT_VERSION = "2026-11-07"
# The text of the Retention consent form (Settings > Personalization): "I authorise the Super Admin to keep and restore what we delete
# from the recycle bin". Bump it when that text changes; the server refuses a consent given on an older text.
RETENTION_CONSENT_VERSION = "2026-12-09"
CONSENT_ACCEPTED = "accepted"
CONSENT_WITHDRAWN = "withdrawn"


class Consent(TenantMixin, Base):
    """Append-only record of the business-user agreement: one row each time a person accepts it or withdraws it.
    (Named `user_consents` until migration b2c8e4a1d935. The table also carries the company's retention choice, below.)

    The newest row for a user is their current state; older rows are the history (what was agreed, for which
    organisation, in which role, when and from where), so nothing is ever overwritten. `email` is a snapshot of the
    account's email at that moment.

    Retention (Settings > Personalization, app/services/retention.py): whether the Super Admin application may restore this
    company's tools and knowledge bases after the company has deleted them from its recycle bin. The four `*_consent*`
    columns are NULL on every agreement row. They are only ever written, by UPDATE, when an Admin saves that card, and they
    never touch `action`, `version` or the row order, so the agreement checks (app/services/consent.py) do not see them.
    NULL means "never set", which counts as off."""

    __tablename__ = "consents"
    __table_args__ = (
        CheckConstraint("action in ('accepted', 'withdrawn')", name="ck_consents_action"),
        CheckConstraint("storage_consent is null or storage_consent in ('managed', 'custom')", name="ck_consents_storage_consent"),
        Index("ix_consents_user_created", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    version: Mapped[str] = mapped_column(String, nullable=False)  # which text of the agreement
    action: Mapped[str] = mapped_column(String, nullable=False)  # "accepted" | "withdrawn"
    organisation_name: Mapped[str | None] = mapped_column(String, nullable=True)
    designation: Mapped[str | None] = mapped_column(String, nullable=True)  # the person's role in that organisation
    email: Mapped[str] = mapped_column(String, nullable=False)
    ip: Mapped[str | None] = mapped_column(String, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Retention (see the class note). Each flag has its own date: the moment its value last changed. All four stay NULL on a
    # row nobody has saved the Personalization card onto.
    tools_consent: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    kb_consent: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    tools_consent_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    kb_consent_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # The proof of who gave or withdrew each box's consent: {"state": "granted", "at", "email", "userId", "organisationName",
    # "designation", "version", "ip", "userAgent"} or {"state": "revoked", "at", "email", "userId", "itemsDeleted"}. Latest only:
    # the history will come from the application audit log. NULL until a box is saved. Written with the flag, same rows.
    tools_consent_proof: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    kb_consent_proof: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Where the company's Knowledge Base files and search data live (Settings > Database Setup, app/services/storage_choice.py): NULL = not
    # chosen yet (an upload is refused), "managed" (Hi & Hello's own AWS and Pinecone) or "custom" (the company's own). Same pattern as the
    # retention values above: written by UPDATE onto every Admin's newest row, read as the company's newest non-NULL value. The proof holds
    # who chose, when and from where, never a secret: the company's own keys live encrypted in tenant_storage_settings.
    storage_consent: Mapped[str | None] = mapped_column(String, nullable=True)
    storage_consent_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    storage_consent_proof: Mapped[dict | None] = mapped_column(JSON, nullable=True)
