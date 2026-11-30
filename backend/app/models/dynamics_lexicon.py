import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.tenant import TenantMixin


class DynamicsLexicon(TenantMixin, Base):
    """H17 pronunciation lexicon: one tenant's terms and how to say them (for example BHK spoken as "bee aitch kay").

    Versioned: a change is a NEW row and the newest active row wins, so an edit never rewrites history and applies to the next call
    without a deploy. `entries` is a JSON object {term: spoken form}. The version string also goes into the audio cache voice
    fingerprint (app/tts/voice_fingerprint.py), so cached clips made with an older lexicon are never replayed."""

    __tablename__ = "dynamics_lexicon"
    __table_args__ = (
        UniqueConstraint("tenant_id", "version", name="uq_dynamics_lexicon_tenant_version"),
        Index("ix_dynamics_lexicon_tenant_active", "tenant_id", "active"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )
    version: Mapped[str] = mapped_column(String, nullable=False)
    entries: Mapped[dict] = mapped_column(JSON, nullable=False, server_default="{}")
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
