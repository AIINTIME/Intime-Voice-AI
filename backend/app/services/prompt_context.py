"""Shared system-prompt-building and Knowledge Base retrieval helpers used by both the live-call
pipeline (app/livekit/agent_session.py, app/livekit/worker.py) and the Test Agent chat preview
(app/services/test_reply.py). Originally split out of the now-removed custom engine's
conversation_turn.py so Test Agent chat — a plain HTTP request/response feature with nothing to
do with live calls — never needed to import that module's much heavier dependency graph. This
module's own dependencies are deliberately limited to what these functions actually use:
SQLAlchemy (already a shared dependency) and app.services.vector_store.
"""

import logging
import uuid

from sqlalchemy import select

from app.database import SessionLocal
from app.models.knowledge import AgentKnowledgeBase
from app.services import vector_store

logger = logging.getLogger("prompt_context")

FALLBACK_REPLY = "Sorry, I'm having trouble right now — could you say that again?"
KB_MAX_CHUNKS_IN_PROMPT = 6

# Scripts written for a more capable platform (this one was ported from ReachALL) assume a
# templating engine that fills in {{context.candidate_name}}-style placeholders before the LLM
# ever sees the prompt. No such engine exists here — that's a real, larger feature (tool-calling,
# per-call context variables, webhook automation) explicitly out of scope for now. This is a
# narrow, deliberate exception: the two placeholders below are already known before the call
# starts (they're just the linked Contact's name/phone), so substituting them is safe and cheap.
# Everything else ({{selected_date}}, {{wbjee_rank}}, etc.) is only known mid-call and stays
# unresolved — the guardrail appended below stops those from being read aloud as raw syntax.
UNRESOLVED_TEMPLATE_GUARDRAIL = (
    "\n\nIMPORTANT: if any instruction above still contains a placeholder written like "
    "{{something}} that has not been replaced with a real value, do not say that placeholder "
    "text out loud under any circumstances. Skip that detail naturally instead — for example, "
    "use a generic greeting with no name rather than reading raw template syntax."
)

# Mitigates a real observed bug: when replying in Hindi/Bengali or code-switching between
# languages, the LLM sometimes transliterates English proper nouns into the local script (e.g.
# "Haldia" -> "हल्त्या"), which sounds broken when spoken. This is a heuristic guardrail, not a
# guarantee — the durable fix is the agent's own system prompt being explicit about this, which
# is client content we don't edit on their behalf.
PROPER_NOUN_SCRIPT_GUARDRAIL = (
    "\n\nIMPORTANT: proper nouns — institute names, company names, product names, and people's "
    "names — must always be spoken in their original Latin-script spelling, even when the rest "
    "of your reply is in Hindi, Bengali, or any other language or code-switched mix. Never "
    "transliterate a proper noun into a different script."
)


def apply_known_context_vars(system_prompt: str, contact_name: str | None, contact_phone: str | None) -> str:
    if contact_name:
        system_prompt = system_prompt.replace("{{context.candidate_name}}", contact_name)
    if contact_phone:
        system_prompt = system_prompt.replace("{{context.caller_number}}", contact_phone)
    return system_prompt + UNRESOLVED_TEMPLATE_GUARDRAIL + PROPER_NOUN_SCRIPT_GUARDRAIL


def agent_has_kb(agent_id: uuid.UUID, call_id: uuid.UUID | None = None) -> bool:
    """Single blocking existence check — does this agent have *any* Knowledge Base collection
    attached at all? Split out from the actual retrieval so a live call can check this once per
    call (see CallSession.has_kb) instead of once per turn: for an agent with no KB attached
    (the common case), that's a wasted Postgres round-trip on every single turn otherwise."""
    db = SessionLocal()
    try:
        return (
            db.scalar(
                select(AgentKnowledgeBase.collection_id)
                .where(AgentKnowledgeBase.agent_id == agent_id)
                .limit(1)
            )
            is not None
        )
    except Exception:
        logger.exception("[call=%s] KB collection lookup failed for agent %s — assuming no KB", call_id, agent_id)
        return False
    finally:
        db.close()


def retrieve_kb_context(query: str, call_id: uuid.UUID | None = None) -> tuple[str, int]:
    """Returns (prompt_context, chunk_count). Assumes the caller has already confirmed (and
    cached, per-call) that the agent has a KB attached — see agent_has_kb — this only does the
    actual vector search, which genuinely can't run before the query text (the caller's
    transcribed utterance) is known.

    Only makes a single retrieval call — not one per attached collection. That per-collection
    loop made sense against pgvector (each collection was a genuinely separate, filtered
    search), but Pinecone retrieval today has no per-collection isolation (everything lives in
    one shared namespace, see app/services/vector_store.py) — looping would just re-run the
    identical query multiple times, risking duplicate chunks in the prompt and wasting a real
    network round-trip per extra collection on the voice-to-voice latency path."""
    try:
        results = vector_store.search(query, top_k=KB_MAX_CHUNKS_IN_PROMPT)
    except Exception:
        logger.exception("[call=%s] KB retrieval failed", call_id)
        return "", 0

    chunks = [r["text"] for r in results]
    if not chunks:
        return "", 0
    return "Relevant context from the knowledge base:\n" + "\n---\n".join(chunks), len(chunks)


def retrieve_kb_context_for_agent(agent_id: uuid.UUID, query: str, call_id: uuid.UUID | None = None) -> tuple[str, int]:
    """Convenience wrapper for single-shot, non-latency-critical callers (e.g. the Test Agent
    chat) that have no per-call CallSession.has_kb to reuse — checks + retrieves in one call."""
    if not agent_has_kb(agent_id, call_id):
        return "", 0
    return retrieve_kb_context(query, call_id)
