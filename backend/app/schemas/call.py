import uuid
from datetime import datetime
from typing import Any

from app.schemas.base import CamelModel


class CallSummaryOut(CamelModel):
    id: uuid.UUID
    direction: str
    started_at: datetime
    ended_at: datetime | None
    duration_sec: int | None
    disposition: str


class CallOut(CamelModel):
    id: uuid.UUID
    direction: str
    started_at: datetime
    ended_at: datetime | None
    duration_sec: int | None
    disposition: str
    breach_tags: list[str]
    # This app's own GET /api/calls/{id}/recording path, not an S3 link of any kind — see
    # app/routers/calls.py::_to_call_out and get_call_recording. Needs the usual Authorization
    # header, same as every other route.
    recording_url: str | None
    transcript: list[dict[str, Any]] | None
    # Multi-lane Recording timeline data (Audio/Agent/Delay/User/Events) — see
    # app/models/call.py's own comment for the real event shape. None for calls placed before
    # this shipped, or for calls where no events happened to fire (e.g. a near-instant hangup).
    session_events: list[dict[str, Any]] | None = None
    stt_provider: str | None
    llm_provider: str | None
    tts_provider: str | None
    # { fieldName: value, ... } for exactly the fields declared in the agent's Post-Call
    # Analysis tab — see app/services/post_call_analysis.py. None until the call ends and (if
    # the agent has an extraction schema) the extraction pass has run.
    extracted_data: dict[str, Any] | None = None
    # Real quality-rubric grading result — see app/services/evaluation.py. None until the call
    # ends and (if the agent has a default Evaluator attached and auto-evaluate enabled) the
    # grading pass has run.
    evaluation_result: dict[str, Any] | None = None
    # Campaign calls only: hot / warm / cold, why, who decided ("ai" | "manual"), and whether the lead
    # was later marked as a real sale/booking. See app/services/lead_scoring.py.
    lead_temperature: str | None = None
    lead_reason: str | None = None
    lead_source: str | None = None
    lead_converted: bool = False
    campaign_id: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime

    contact_id: uuid.UUID | None
    contact_name: str | None
    contact_phone: str | None
    client: str | None

    agent_id: uuid.UUID | None
    agent_name: str | None

    has_recording: bool
    has_transcript: bool
    # Set when the data retention job cleaned this call's transcript or recording: the text it left (for example
    # "deleted_under30days_rule"), so the screen can say why there is nothing to show. None otherwise.
    retention_note: str | None = None

    # Derived, not stored — true only while a real call is still actively in progress right now
    # (disposition == "in_progress" is set at call start, worker.py, and cleared once the call
    # finalizes). Powers the Dashboard's Recent Conversations "Live" status badge.
    is_live: bool = False
    # Derived, not stored — true when an in_progress call is already older than
    # settings.max_call_age_minutes, the same threshold app/services/call_guard.py's
    # reap_stale_active_call uses to auto-fail a stuck call. There is no live/zombie signal beyond
    # this age heuristic anywhere in this system (confirmed — no LiveKit room-liveness check is
    # performed here) — surfaced so the Calls History UI can visually distinguish "likely safe to
    # force-end" from "may still be a real, live call" before someone force-ends it.
    is_stale: bool = False


class CallListResponse(CamelModel):
    calls: list[CallOut]
    total: int


class ForceEndCallResponse(CamelModel):
    ended: bool
    was_stale: bool


class DispositionListResponse(CamelModel):
    dispositions: list[str]


class CallCreate(CamelModel):
    """For the voice pipeline to report a real call event once it exists — not used by any
    UI yet, but needed so Calls/Dashboard have something real to aggregate once outbound
    calling is unblocked."""

    contact_id: uuid.UUID | None = None
    agent_id: uuid.UUID | None = None
    direction: str
    started_at: datetime
    ended_at: datetime | None = None
    duration_sec: int | None = None
    disposition: str = "in_progress"
    breach_tags: list[str] = []
    recording_url: str | None = None
    transcript: list[dict[str, Any]] | None = None
    stt_provider: str | None = None
    llm_provider: str | None = None
    tts_provider: str | None = None


class CallBreachUpdate(CamelModel):
    breach_tags: list[str] | None = None
    disposition: str | None = None
    reason: str | None = None
