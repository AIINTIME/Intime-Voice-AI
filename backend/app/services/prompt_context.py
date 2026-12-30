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

from typing import TYPE_CHECKING

from sqlalchemy import select

from app.database import SessionLocal
from app.services.call_context import apply_context_placeholders, sanitize_value
from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase
from app.services import kb_retrieval, vector_store
from app.models.agent import Agent
from app.tenant_guard import bind_session

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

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


def apply_known_context_vars(
    system_prompt: str,
    contact_name: str | None,
    contact_phone: str | None,
    context: dict[str, str] | None = None,
) -> str:
    # `context` (app/services/call_context.py) carries every value known before the call: the built-ins
    # (candidate_name / candidate_email / caller_number) plus any custom field, each usable as {{context.<key>}}.
    # Callers that only know a name/phone (older paths, Test Agent chat) still get those two filled.
    merged = dict(context or {})
    if contact_name:
        merged.setdefault("candidate_name", sanitize_value(contact_name))
    if contact_phone:
        merged.setdefault("caller_number", sanitize_value(contact_phone))
    system_prompt = apply_context_placeholders(system_prompt, merged)
    return system_prompt + UNRESOLVED_TEMPLATE_GUARDRAIL + PROPER_NOUN_SCRIPT_GUARDRAIL


def get_agent_kb_collection_ids(
    agent_id: uuid.UUID, call_id: uuid.UUID | None = None, db: "Session | None" = None
) -> list[uuid.UUID]:
    """Every Knowledge Base collection attached to this agent — each one is its own Pinecone
    namespace (see app/services/vector_store.py), so this is what a caller needs to actually
    search the right data, not just a yes/no existence check. Split out from the actual retrieval
    so a live call can resolve this once per call (see CallSession.has_kb) instead of once per
    turn: for an agent with no KB attached (the common case), that's a wasted Postgres round-trip
    on every single turn otherwise.

    `db` (optional): the call's own, already tenant-bound session. The LiveKit worker keeps that session open for the whole
    call, so opening a second one here costs a second connection, which on a cold process is a full new TLS + login round
    trip (about 0.8 s measured). With `db` given, it is reused and left open for the caller to close; without it a short-lived
    session is opened and closed exactly as before."""
    own_session = db is None
    if own_session:
        db = SessionLocal()
    try:
        agent = db.get(Agent, agent_id)
        if agent is not None:
            bind_session(db, agent.tenant_id)  # only the collections of the agent's own tenant
        # Joined so a collection someone moved to the recycle bin (KnowledgeBase.deleted_at) stops being
        # searched on live calls immediately, without having to also detach it from every agent — see
        # app/routers/knowledge.py::delete_collection.
        return list(
            db.scalars(
                select(AgentKnowledgeBase.collection_id)
                .join(KnowledgeBase, KnowledgeBase.id == AgentKnowledgeBase.collection_id)
                .where(AgentKnowledgeBase.agent_id == agent_id, KnowledgeBase.deleted_at.is_(None))
            ).all()
        )
    except Exception:
        logger.exception("[call=%s] KB collection lookup failed for agent %s — assuming no KB", call_id, agent_id)
        if not own_session:
            db.rollback()  # a failed query leaves the shared session unusable until rolled back
        return []
    finally:
        if own_session:
            db.close()


def live_collection_ids(collection_ids: "list[uuid.UUID] | tuple[uuid.UUID, ...]", call_id: uuid.UUID | None = None) -> tuple[uuid.UUID, ...]:
    """Of these ids, the ones still attached and not sitting in the recycle bin right now (`deleted_at IS NULL`).

    Only needed because a live call's own `collection_ids` is resolved once, at session start (see
    get_agent_kb_collection_ids's own docstring on why), and never re-read for the rest of that call. Without this,
    a collection someone recycle-bins mid-call keeps being searched against live Pinecone data until the call ends
    — see app/config.py::kb_mid_call_revalidation_enabled, off by default.

    Fails open (returns every id unchanged) on any DB error: this guards an existing search, and a bug or outage
    here must never silently stop every call's KB search from running, which failing closed would do."""
    if not collection_ids:
        return tuple(collection_ids)
    db = None
    try:
        db = SessionLocal()
        live = set(db.scalars(select(KnowledgeBase.id).where(KnowledgeBase.id.in_(list(collection_ids)), KnowledgeBase.deleted_at.is_(None))).all())
        return tuple(c for c in collection_ids if c in live)
    except Exception:
        logger.exception("[call=%s] KB liveness check failed — assuming every attached collection is still live", call_id)
        return tuple(collection_ids)
    finally:
        if db is not None:
            db.close()


def retrieve_kb_context(
    query: str, collection_ids: list[uuid.UUID], call_id: uuid.UUID | None = None, tenant_id: uuid.UUID | None = None
) -> tuple[str, int]:
    """Returns (prompt_context, chunk_count). Assumes the caller has already resolved (and
    cached, per-call) which collections the agent has attached — see get_agent_kb_collection_ids
    — this only does the actual vector search, which genuinely can't run before the query text
    (the caller's transcribed utterance) is known.

    Each collection is its own Pinecone namespace, so an agent with more than one attached
    collection is searched once per collection, with the per-collection results merged by score
    and truncated to KB_MAX_CHUNKS_IN_PROMPT overall — never searched as if they were one shared
    namespace, which would let one collection's content leak into a different collection's
    search (the real bug this replaced, see PRD §namespace isolation)."""
    if not collection_ids:
        return "", 0
    identifier = kb_retrieval.identifier_candidate(query)
    if identifier:
        exact = kb_retrieval.exact_identifier_context(identifier, collection_ids, tenant_id)
        if exact:
            return exact, 1
    results: list[dict] = []
    for collection_id in collection_ids:
        try:
            results.extend(
                vector_store.search(query, top_k=KB_MAX_CHUNKS_IN_PROMPT, namespace=str(collection_id), tenant_id=tenant_id)
            )
        except Exception:
            logger.exception("[call=%s] KB retrieval failed for collection %s", call_id, collection_id)

    results.sort(key=lambda r: r.get("score", 0), reverse=True)
    chunks = [r["text"] for r in results[:KB_MAX_CHUNKS_IN_PROMPT] if r.get("text")]
    if not chunks:
        return "", 0
    return "Relevant context from the knowledge base:\n" + "\n---\n".join(chunks), len(chunks)


def _agent_tenant_id(agent_id: uuid.UUID) -> uuid.UUID | None:
    """The agent's tenant, so a tenant that chose its own Pinecone index (Settings > Database Setup) is searched there."""
    db = SessionLocal()
    try:
        agent = db.get(Agent, agent_id)
        return agent.tenant_id if agent is not None else None
    finally:
        db.close()


def retrieve_kb_context_for_agent(agent_id: uuid.UUID, query: str, call_id: uuid.UUID | None = None) -> tuple[str, int]:
    """Convenience wrapper for single-shot, non-latency-critical callers (e.g. the Test Agent
    chat) that have no per-call CallSession.has_kb to reuse — resolves + retrieves in one call."""
    collection_ids = get_agent_kb_collection_ids(agent_id, call_id)
    if not collection_ids:
        return "", 0
    return retrieve_kb_context(query, collection_ids, call_id, tenant_id=_agent_tenant_id(agent_id))
