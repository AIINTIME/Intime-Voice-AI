import uuid
from datetime import datetime

from sqlalchemy import ARRAY, JSON, Boolean, DateTime, Float, Integer, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Agent(Base):
    __tablename__ = "agents"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str] = mapped_column(String, nullable=False)
    client: Mapped[str] = mapped_column(String, nullable=False, index=True)
    industry: Mapped[str | None] = mapped_column(String, nullable=True)
    type: Mapped[str] = mapped_column(String, server_default="inbound", nullable=False)
    status: Mapped[str] = mapped_column(String, server_default="draft", nullable=False)

    # Wizard-only identity fields (New Agent modal step 1) — previously captured in the wizard
    # but never persisted anywhere the builder tabs could read them back.
    designation: Mapped[str | None] = mapped_column(String, nullable=True)
    company_name: Mapped[str | None] = mapped_column(String, nullable=True)
    company_description: Mapped[str | None] = mapped_column(String, nullable=True)
    languages: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    primary_language: Mapped[str | None] = mapped_column(String, nullable=True)
    gender: Mapped[str | None] = mapped_column(String, nullable=True)
    tone: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    call_goal: Mapped[str | None] = mapped_column(String, nullable=True)

    # Prompt tab
    system_prompt: Mapped[str | None] = mapped_column(String, nullable=True)
    persona_name: Mapped[str | None] = mapped_column(String, nullable=True)
    persona_tone: Mapped[str | None] = mapped_column(String, nullable=True)

    # LLM tab
    llm_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    llm_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    temperature: Mapped[float | None] = mapped_column(Float, server_default="0.3")
    max_tokens: Mapped[int | None] = mapped_column(Integer, server_default="512")

    # STT tab
    stt_primary: Mapped[str | None] = mapped_column(String, nullable=True)
    stt_fallback: Mapped[str | None] = mapped_column(String, nullable=True)
    stt_language: Mapped[str | None] = mapped_column(String, nullable=True)

    # TTS tab
    tts_primary_voice: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_fallback_voice: Mapped[str | None] = mapped_column(String, nullable=True)

    # Engine (VAD) tab
    barge_in_sensitivity: Mapped[int | None] = mapped_column(Integer, server_default="50")
    endpointing_timeout_ms: Mapped[int | None] = mapped_column(Integer, server_default="700")
    echo_cancellation: Mapped[bool | None] = mapped_column(Boolean, server_default="true")
    # "fixed" uses endpointing_timeout_ms as-is (unchanged default behavior); "dynamic" scales
    # the required silence between endpointing_min_ms/endpointing_max_ms based on how long the
    # caller has been talking — see app/services/vad.py::dynamic_endpointing_ms.
    endpointing_mode: Mapped[str] = mapped_column(String, server_default="fixed", nullable=False)
    endpointing_min_ms: Mapped[int] = mapped_column(Integer, server_default="500", nullable=False)
    endpointing_max_ms: Mapped[int] = mapped_column(Integer, server_default="3000", nullable=False)
    # Extends the endpointing delay to endpointing_max_ms when the caller appears to be
    # dictating (digits/words with pauses between them) rather than finished talking.
    wait_for_more_input: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    # Call / compliance tab
    calling_hours_start: Mapped[str | None] = mapped_column(String, nullable=True)
    calling_hours_end: Mapped[str | None] = mapped_column(String, nullable=True)
    require_dnd_scrub: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    sip_trunk_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    # Extractions tab: structured output schema, stored as JSON
    extraction_schema: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)

    # Inbound routing tab, stored as JSON array of { did, routesTo, note }
    inbound_routes: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)

    # Background Audio tab
    background_audio_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    background_audio_url: Mapped[str | None] = mapped_column(String, nullable=True)
    background_audio_volume: Mapped[float] = mapped_column(Float, server_default="0.3", nullable=False)

    # Wizard-only fields carried through so the builder tabs stop losing data
    welcome_message: Mapped[str | None] = mapped_column(String, nullable=True)
    guardrails: Mapped[str | None] = mapped_column(String, nullable=True)
    conversation_flow: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    closing_line: Mapped[str | None] = mapped_column(String, nullable=True)
    hangup_prompt: Mapped[str | None] = mapped_column(String, nullable=True)

    live_version: Mapped[int] = mapped_column(Integer, server_default="1", nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    calls: Mapped[list["Call"]] = relationship(back_populates="agent")  # noqa: F821
