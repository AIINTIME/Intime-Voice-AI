"""Writes the exact same Call fields on call end that the "custom" engine's
app/services/conversation_turn.py::finalize_call() does, so Calls/Dashboard/the frontend need
zero changes regardless of which engine actually ran the call.

Deliberately NOT a refactor of finalize_call() itself — that function reads from a CallSession
(VAD/audio-buffer/turn-taking state specific to the custom engine's WebSocket loop), which has no
equivalent here. This is a small, parallel function taking plain values instead, kept in exact
field-for-field parity by comment and by the shared `app.services.post_call_analysis` extraction
call — not by shared code, since the two engines' call lifecycles are genuinely different shapes.
"""

import logging
import uuid
from datetime import datetime, timezone

from app.database import SessionLocal
from app.tenant_guard import bind_session
from app.models.agent import Agent
from app.models.call import Call
from app.models.campaign import Campaign
from app.models.evaluator import Evaluator
from app.services import evaluation, lead_scoring, post_call_analysis
from app.services.integration_events import emit_call_ended

logger = logging.getLogger("livekit_call_finalizer")


def finalize_livekit_call(
    call_id: uuid.UUID,
    transcript_log: list[dict],
    *,
    session_events: list[dict] | None = None,
    recording_object_key: str | None = None,
    recording_storage: str = "platform",
    force_failed: bool = False,
    stt_provider: str | None = None,
    llm_provider: str | None = None,
    tts_provider: str | None = None,
    agent: Agent | None = None,
) -> None:
    """Call once when a LiveKit room/job for this call ends (participant disconnected, or the
    job is otherwise done). `transcript_log` must be the same [{"role", "content", "ts"}, ...]
    shape conversation_turn.py already writes to Call.transcript."""
    logger.info("[call=%s] LIVEKIT_FINALIZE_CALL_STARTED", call_id)
    db = SessionLocal()
    try:
        call = db.get(Call, call_id)
        if not call:
            logger.warning("[call=%s] LIVEKIT_FINALIZE_CALL: no matching Call row found", call_id)
            return
        # The evaluator, the campaign and the integration events below all belong to the call's own tenant.
        bind_session(db, call.tenant_id)
        now = datetime.now(timezone.utc)
        call.ended_at = now
        started = call.started_at
        if started is not None:
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            call.duration_sec = max(0, int((now - started).total_seconds()))
        if force_failed:
            call.disposition = "failed"
        else:
            call.disposition = "completed" if transcript_log else "no_answer"
        call.transcript = transcript_log
        if session_events:
            call.session_events = session_events
        # Real value repurposing (2026-09-30): this column now holds the S3 object KEY, not a
        # playable URL directly — the bucket is private, so app/routers/calls.py generates a
        # fresh, short-lived presigned URL from this key on every request instead of one being
        # stored permanently (app/services/s3_storage.py::presigned_recording_url). None (no
        # recording) is left untouched rather than overwritten, since a later retry of this same
        # call's finalize (e.g. a crash-recovery re-run) should never erase an already-recorded key.
        if recording_object_key:
            call.recording_url = recording_object_key
            call.recording_storage = recording_storage  # "platform" or "custom": which bucket the key is in
        if stt_provider:
            call.stt_provider = stt_provider
        if llm_provider:
            call.llm_provider = llm_provider
        if tts_provider:
            call.tts_provider = tts_provider

        if agent:
            try:
                call.extracted_data = post_call_analysis.extract_post_call_fields(agent, transcript_log)
            except Exception:
                logger.exception("[call=%s] LIVEKIT post-call extraction crashed", call_id)

            try:
                if evaluation.should_auto_evaluate(agent, call):
                    evaluator = db.get(Evaluator, agent.default_evaluator_id)
                    if evaluator:
                        call.evaluation_result = evaluation.grade_call(agent, evaluator, transcript_log)
            except Exception:
                logger.exception("[call=%s] LIVEKIT post-call evaluation crashed", call_id)

        # Campaign calls that reached a person get a hot/warm/cold lead score (best effort; never blocks the call end).
        if call.campaign_id and not force_failed and call.disposition == "completed" and lead_scoring.has_conversation(transcript_log):
            try:
                campaign = db.get(Campaign, call.campaign_id)
                lead_scoring.score_call(db, call, agent, campaign.lead_rubric if campaign else None)
            except Exception:
                logger.exception("[call=%s] LIVEKIT lead scoring crashed", call_id)

        # Queue `call.ended` for any matching Integrations (n8n/Make/Zapier/…). After extraction and
        # evaluation so the payload carries them; never raises (runs in its own savepoint).
        emit_call_ended(db, call)

        try:
            db.commit()
            logger.info("[call=%s] LIVEKIT_FINALIZE_CALL_COMPLETE disposition=%s", call_id, call.disposition)
        except Exception:
            db.rollback()
            logger.exception("[call=%s] LIVEKIT_FINALIZE_CALL_FAILED", call_id)
    finally:
        db.close()
