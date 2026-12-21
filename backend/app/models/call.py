import uuid
from datetime import datetime

from sqlalchemy import ARRAY, JSON, DateTime, ForeignKey, Integer, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.tenant import TenantMixin


class Call(TenantMixin, Base):
    __tablename__ = "calls"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    # Set only for calls with no linked Contact (e.g. Bulk Call from CSV — deliberately never
    # saved as a Contact row). _to_call_out falls back to these so the Calls page still shows a
    # real name/phone instead of blanks when contact_id is None.
    ad_hoc_caller_name: Mapped[str | None] = mapped_column(String, nullable=True)
    ad_hoc_caller_phone: Mapped[str | None] = mapped_column(String, nullable=True)
    # {"email": ..., "custom": {...}} for the same contact-less calls: the values behind {{context.<key>}} placeholders
    # and the Tool `callContext` (app/services/call_context.py). None for calls with a linked Contact (read live).
    ad_hoc_context: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Set when this call was placed by an outbound campaign (app/services/campaign_runner.py) so campaign
    # stats, the Call Log tab and webhook payloads can filter by campaign. No ON DELETE needed beyond SET NULL.
    campaign_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True, index=True)
    campaign_contact_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("campaign_contacts.id", ondelete="SET NULL"), nullable=True)
    # The logged-in person who placed this outbound call (a manual call, a Bulk Call, a campaign's creator, or whoever scheduled it).
    # Empty for inbound calls, for API-key calls and for rows from before this column. Read by the voice worker to say who a call's
    # stored usage belongs to (call_usage.user_id). Not named created_by_user_id on purpose: that name is reserved for the
    # assignable root tables and changes who may see a record.
    placed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    direction: Mapped[str] = mapped_column(String, nullable=False)  # "inbound" | "outbound"
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_sec: Mapped[int | None] = mapped_column(Integer, nullable=True)
    disposition: Mapped[str] = mapped_column(String, server_default="in_progress", nullable=False)
    breach_tags: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}", nullable=False)
    # Despite the name, this holds the S3 OBJECT KEY the recording is stored at
    # (app/services/s3_storage.py::recording_object_key), not a directly playable URL — the
    # bucket is private (real recordings are sensitive candidate/customer audio). This app's own
    # frontend never gets any S3 URL from this key, presigned or otherwise (2026-11-24) — instead
    # app/routers/calls.py::get_call_recording streams the object through this backend on every
    # request (CallOut.recording_url is that route's own path, not derived from this key
    # directly). Column name kept as-is (not renamed) since this is the exact field the
    # pre-LiveKit "custom" engine used for a real playable URL, and every existing consumer
    # (dashboard, exports) already expects this name. The public /api/v1 API and webhook
    # deliveries (app/services/public_data.py, integration_events.py) are a different trust
    # boundary — those genuinely external consumers still get a short-lived presigned URL from
    # this key directly, since they can't carry this app's own session auth.
    recording_url: Mapped[str | None] = mapped_column(String, nullable=True)
    # Which bucket holds the file `recording_url` points at: "platform" (our bucket: every Managed call and every call recorded
    # before the company storage choice applied to recordings) or "custom" (the company's own bucket, read with its saved AWS keys).
    recording_storage: Mapped[str] = mapped_column(String, nullable=False, server_default="platform", default="platform")
    # Vobiz's own call identifier (place_call()'s response, e.g. request_uuid) — needed to hang
    # up a call programmatically via DELETE /Account/{auth_id}/Call/{call_uuid}/ (see
    # app/services/vobiz.py:hangup_call). Not captured before this — previously only logged once.
    vobiz_call_uuid: Mapped[str | None] = mapped_column(String, nullable=True)
    transcript: Mapped[dict | list | None] = mapped_column(JSON, nullable=True)
    # Per-call event timeline powering the Calls tab's multi-lane Recording view (Audio/Agent/
    # Delay/User/Events lanes, matching LiveKit Cloud's own session-observability page) — each
    # entry is {id, type, lane, start, end?, ...type-specific fields}, "start"/"end" in seconds
    # since call start. Built from real session events only (app/livekit/agent_session.py::
    # attach_call_diagnostics) — agent/user speaking segments from the real agent_state_changed/
    # user_state_changed transitions, delay markers from the real metrics_collected event already
    # used for log-only diagnostics, and one "events" lane entry per real conversation turn/
    # interruption. Separate from `transcript` (that one stays flat role/content/ts for the
    # existing colored-bubble view and Post-Call Analysis) since this is strictly richer,
    # timeline-positioned data the simpler view doesn't need.
    session_events: Mapped[list | None] = mapped_column(JSON, nullable=True)
    stt_provider: Mapped[str | None] = mapped_column(String, nullable=True)
    llm_provider: Mapped[str | None] = mapped_column(String, nullable=True)
    tts_provider: Mapped[str | None] = mapped_column(String, nullable=True)
    # { fieldName: value, ... } — populated after the call ends by
    # app/services/post_call_analysis.py, using exactly the fields declared in the agent's
    # Post-Call Analysis tab (Agent.extraction_schema). Only those declared fields are ever
    # captured, even if the caller and agent discussed other things not in that schema.
    extracted_data: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # { evaluatorId, evaluatorName, overallPass, passCount, failCount,
    #   criteria: [{criterionId, name, pass, reason}], gradedAt } — populated by
    # app/services/evaluation.py::grade_call, either automatically after the call ends
    # (call_finalizer.py, gated by Agent.auto_evaluate_calls/evaluation_sample_percentage/
    # evaluation_min_call_duration_sec) or manually via POST /api/evaluators/{id}/grade-call/{id}.
    # A separate column from extracted_data since the two have genuinely different shapes (a flat
    # value-map vs. a list of graded pass/fail criteria) and different purposes.
    evaluation_result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Lead temperature ("hot" | "warm" | "cold") for campaign calls that reached a person, set by
    # app/services/lead_scoring.py (lead_source="ai") or by a person (lead_source="manual", never
    # overwritten by the AI afterwards). lead_converted_at is set by a person (or CRM) once the lead
    # actually bought / booked; the call itself cannot tell us that.
    lead_temperature: Mapped[str | None] = mapped_column(String, nullable=True)
    lead_reason: Mapped[str | None] = mapped_column(String, nullable=True)
    lead_source: Mapped[str | None] = mapped_column(String, nullable=True)
    lead_scored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    lead_converted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    contact: Mapped["Contact | None"] = relationship(back_populates="calls")  # noqa: F821
    agent: Mapped["Agent | None"] = relationship(back_populates="calls")  # noqa: F821
