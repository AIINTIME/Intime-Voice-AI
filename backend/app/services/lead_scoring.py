"""Hot / warm / cold lead temperature for campaign calls that reached a person.

After such a call ends, a cheap LLM pass reads the transcript against a rubric and returns one of
hot / warm / cold plus a one-line reason. It is a judgement, so a person can always override it
(source "manual" is never overwritten by the AI). A failure here never breaks call finalisation.
"""

import json
import logging
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.call import Call
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.services import leads
from app.services.llm_text import get_llm_provider
from app.services.integration_events import EVENT_LEAD_QUALIFIED, QUALIFIED_DISPOSITION, emit_call_event
from app.services.post_call_analysis import _parse_json_object, _transcript_to_text

logger = logging.getLogger("lead_scoring")

TEMPERATURES = ("hot", "warm", "cold")
MAX_REASON_CHARS = 240
MAX_RUBRIC_CHARS = 2000
MAX_TRANSCRIPT_CHARS = 12000

DEFAULT_RUBRIC = (
    "HOT: the person clearly wants to go ahead - agrees to a visit/demo/booking/payment, asks for price or next steps, "
    "gives a time for a callback, or says yes to being contacted by a human.\n"
    "WARM: some interest but not ready - wants more information, says 'maybe later', asks to be called back without a "
    "specific commitment, or is comparing options.\n"
    "COLD: no interest - refuses, says not relevant, wrong person, asks not to be called again, or the call was too "
    "short or empty to show any interest."
)


def has_conversation(transcript) -> bool:
    """True only when the other person actually said something."""
    return isinstance(transcript, list) and any(
        isinstance(t, dict) and t.get("role") == "user" and (t.get("content") or "").strip() for t in transcript
    )


def build_system_prompt(rubric: str | None) -> str:
    rules = (rubric or "").strip()[:MAX_RUBRIC_CHARS] or DEFAULT_RUBRIC
    return (
        "You grade how interested a person is after a phone call from an AI agent. Read the transcript and decide "
        "the lead temperature using these rules:\n"
        f"{rules}\n\n"
        'Reply with ONE JSON object only, no markdown: {"temperature": "hot" | "warm" | "cold", "reason": "<one short sentence>"}. '
        "Base it only on what was actually said. If unsure, choose the cooler option."
    )


def parse_result(raw: str) -> tuple[str, str] | None:
    """(temperature, reason) from the model output, or None when it is not usable."""
    data = _parse_json_object(raw or "")
    if not data:
        return None
    temp = str(data.get("temperature") or "").strip().lower()
    if temp not in TEMPERATURES:
        return None
    reason = str(data.get("reason") or "").strip()[:MAX_REASON_CHARS]
    return temp, reason


def score_transcript(agent: Agent | None, transcript: list[dict], rubric: str | None) -> tuple[str, str] | None:
    """Asks the agent's configured LLMs (primary then fallback) to grade the call. None on any failure."""
    if agent is None or not has_conversation(transcript):
        return None
    text = _transcript_to_text(transcript)[:MAX_TRANSCRIPT_CHARS]
    system_prompt = build_system_prompt(rubric)
    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        try:
            raw = get_llm_provider(agent.tenant_id, provider_id).generate_reply(
                system_prompt=system_prompt, messages=[{"role": "user", "content": text}], temperature=0.0, max_tokens=120
            )
            parsed = parse_result(raw)
            if parsed:
                return parsed
            logger.warning("Lead scoring: provider %s returned unusable output, trying next", provider_id)
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("Lead scoring: provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("Lead scoring: provider %s failed, trying next", provider_id)
    return None


def apply_score(db: Session, call: Call, temperature: str, reason: str, source: str, *, actor_user_id=None) -> bool:
    """Writes the score onto the call (no commit). A hot lead becomes the 'Qualified Lead' disposition and queues
    the lead.qualified event. The person's lead card (app/services/leads.py) is updated too, in a savepoint so a failure
    there never breaks this. Returns False (and changes nothing) if a person already set this call's score and the
    new one comes from the AI."""
    if temperature not in TEMPERATURES:
        raise ValueError(f"unknown temperature {temperature!r}")
    if source == "ai" and call.lead_source == "manual":
        return False
    previous_disposition = call.disposition
    call.lead_temperature = temperature
    call.lead_reason = reason[:MAX_REASON_CHARS] if reason else None
    call.lead_source = source
    call.lead_scored_at = datetime.now(timezone.utc)
    if temperature == "hot" and call.disposition == "completed":
        call.disposition = QUALIFIED_DISPOSITION
        emit_call_event(db, call, EVENT_LEAD_QUALIFIED, previous_disposition=previous_disposition)
    elif temperature != "hot" and call.disposition == QUALIFIED_DISPOSITION and source == "manual":
        # a person downgraded a lead the AI had called hot: it is no longer a qualified lead
        call.disposition = "completed"
    leads.record_score_safely(db, call, temperature, call.lead_reason or "", source, actor_user_id=actor_user_id)
    return True


def score_call(db: Session, call: Call, agent: Agent | None, rubric: str | None) -> bool:
    """Scores one finished campaign call with the AI. True if a score was stored."""
    result = score_transcript(agent, call.transcript or [], rubric)
    if result is None:
        return False
    return apply_score(db, call, result[0], result[1], "ai")
