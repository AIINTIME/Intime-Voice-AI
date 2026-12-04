import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin

AI_KINDS = ("llm", "stt", "tts")


class TenantAiDefault(TenantMixin, Base):
    """The model or provider an Admin chose as this company's default for LLM, STT or TTS (Settings > Model & AI Preferences).

    One row per tenant and kind. `primary_ref` and `fallback_ref` hold this application's own provider ids, the same ids an
    agent stores in llm_primary / stt_primary / tts_primary_voice (for example "gemini-2.5-flash" or "sarvam-saaras-v3").
    What an Admin may choose is decided by the Super Admin's allocations (app/services/ai_preferences.py); this table only
    remembers the choice. A new agent starts with these values (app/routers/agents.py::create_agent). Existing agents are
    never changed by it."""

    __tablename__ = "tenant_ai_defaults"
    __table_args__ = (
        UniqueConstraint("tenant_id", "kind", name="uq_tenant_ai_defaults_tenant_kind"),
        CheckConstraint("kind in ('llm', 'stt', 'tts')", name="ck_tenant_ai_defaults_kind"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    kind: Mapped[str] = mapped_column(String, nullable=False)
    primary_ref: Mapped[str] = mapped_column(String, nullable=False)
    fallback_ref: Mapped[str | None] = mapped_column(String, nullable=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
