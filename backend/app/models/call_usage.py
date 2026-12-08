"""Stored per-call consumption: which call, and how much LLM, STT and TTS it used (db_change.md section 22).

Two tables:
- call_usage: one row per call, real or test. Who started it, which agent and contact, when, and what the agent was set to use.
- call_usage_items: one row per call, service, provider and model. The numbers (tokens, characters, seconds).

Only ids, provider and model names and plain numbers are stored. No contact name or phone, no transcript, no prompt, no key.
Raw units only: no price and no credit is computed here. The numbers come from LiveKit's own usage reports (the same ones
CONSUMPTION_LOGGING_ENABLED prints), so a provider may bill more than they show (failed and cancelled requests).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.tenant import TenantMixin

# Who started the call.
STARTED_BY_USER = "user"  # a logged-in person (user_id is set)
STARTED_BY_EXTERNAL_USER = "external_user"  # an inbound caller, or a visitor on the public demo: no logged-in person is involved
STARTED_BY_SYSTEM = "system"  # no person is known (an API key, or a row from before the creator was saved)
STARTED_BY_VALUES = (STARTED_BY_USER, STARTED_BY_EXTERNAL_USER, STARTED_BY_SYSTEM)

SERVICES = ("llm", "stt", "tts")
ROLES = ("primary", "fallback", "other")
DIRECTIONS = ("inbound", "outbound", "test")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} in (" + ", ".join(f"'{v}'" for v in values) + ")"


class CallUsage(TenantMixin, Base):
    __tablename__ = "call_usage"
    __table_args__ = (
        CheckConstraint(_in("started_by", STARTED_BY_VALUES), name="ck_call_usage_started_by"),
        CheckConstraint(_in("direction", DIRECTIONS), name="ck_call_usage_direction"),
        Index("ix_call_usage_tenant_started", "tenant_id", "started_at"),
    )

    # The id the logs print as call=... For a real call it is also calls.id. A test call has no Call row, so this is its own id.
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    # The logged-in person who started the call. Empty for inbound calls and when no person is known (see started_by).
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    started_by: Mapped[str] = mapped_column(String, nullable=False)
    # The Calls page row. Empty for a test call. SET NULL keeps the usage when a call row is ever removed.
    call_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("calls.id", ondelete="SET NULL"), nullable=True, index=True)
    # Id only. The contact's name and phone stay in contacts (they can be encrypted there) and are never copied here.
    contact_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True)
    is_test: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    direction: Mapped[str] = mapped_column(String, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_sec: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # What the agent was set to use when the call began (the configured ids). What actually served each request is in the items.
    llm_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    llm_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    stt_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    stt_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    # Did our totals equal LiveKit's own running totals (AgentSession.usage). Empty when that total was not available.
    crosscheck_match: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    items: Mapped[list["CallUsageItem"]] = relationship(back_populates="usage", cascade="all, delete-orphan", passive_deletes=True)


class CallUsageItem(TenantMixin, Base):
    __tablename__ = "call_usage_items"
    __table_args__ = (
        UniqueConstraint("call_usage_id", "service", "provider", "model", name="uq_call_usage_items_call_service_provider_model"),
        CheckConstraint(_in("service", SERVICES), name="ck_call_usage_items_service"),
        CheckConstraint(_in("role", ROLES), name="ck_call_usage_items_role"),
        Index("ix_call_usage_items_tenant_created", "tenant_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()"))
    call_usage_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("call_usage.id", ondelete="CASCADE"), nullable=False, index=True)
    service: Mapped[str] = mapped_column(String, nullable=False)
    # Who actually served the requests, as the LiveKit report names them.
    provider: Mapped[str] = mapped_column(String, nullable=False)
    model: Mapped[str] = mapped_column(String, nullable=False)
    # Best effort: matched against what the agent was set to use. "other" when it matches neither (a router or an unknown name).
    role: Mapped[str] = mapped_column(String, nullable=False, server_default="other")
    requests: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    cancelled: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    # LLM tokens. For STT and TTS they stay empty unless the provider reports them. Empty means "not reported", never "zero".
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cached_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cache_creation_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reasoning_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # STT and TTS audio length in seconds, and TTS characters.
    audio_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    characters: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    usage: Mapped[CallUsage] = relationship(back_populates="items")
