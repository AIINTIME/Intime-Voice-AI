"""Builds a LiveKit AgentSession from an Agent DB row — the "livekit" engine's equivalent of
app/services/conversation_turn.py's handle_turn(), reusing the same provider_mapping.py-built
plugin instances and the same shared KB retrieval function every other part of this platform uses.

Every class/method used here (Agent, AgentSession, ChatContext.add_message, the
on_user_turn_completed hook, inference.TurnDetector) was confirmed via introspection of the real,
installed `livekit-agents` 1.8.2 package before being written — not assumed from memory or docs,
since this API has changed release to release (the older `livekit.plugins.turn_detector` module is
already deprecated in favor of `livekit.agents.inference.TurnDetector`, confirmed directly).
"""

import logging
import uuid

from livekit import agents
from livekit.agents import inference
from livekit.plugins import silero
from sqlalchemy.orm import Session

from app.models.agent import Agent as AgentModel
from app.services import kb_retrieval
from livekit_worker import provider_mapping

logger = logging.getLogger("livekit_agent_session")

KB_MAX_CHUNKS_IN_PROMPT = 5


def _apply_guardrails(system_prompt: str, agent: AgentModel) -> str:
    if agent.guardrails:
        return f"{system_prompt}\n\nGuardrails (follow these instructions): {agent.guardrails}"
    return system_prompt


class OmniBoundAgent(agents.Agent):
    """A LiveKit Agent whose one addition over the plain base class is Knowledge Base grounding:
    on every completed caller turn, search the same shared Pinecone-backed KB
    (app/services/kb_retrieval.py::search_collection) the "custom" engine's
    conversation_turn.py::_retrieve_kb_context uses, and inject whatever comes back as a system
    message before the LLM runs — mirrors that function's behavior without sharing its code,
    since the two engines' turn lifecycles don't share a common call shape."""

    def __init__(self, *, instructions: str, agent_row: AgentModel, db: Session, **kwargs):
        super().__init__(instructions=instructions, **kwargs)
        self._agent_row = agent_row
        self._db = db

    async def on_user_turn_completed(self, turn_ctx: agents.llm.ChatContext, new_message: agents.llm.ChatMessage) -> None:
        query = new_message.text_content
        if not query:
            return
        try:
            results = kb_retrieval.search_collection(self._db, self._agent_row.id, query, top_k=KB_MAX_CHUNKS_IN_PROMPT)
        except Exception:
            logger.exception("[agent=%s] LIVEKIT_KB_RETRIEVAL_FAILED", self._agent_row.id)
            return
        if not results:
            return
        context_text = "\n\n".join(r["text"] for r in results if r.get("text"))
        if context_text:
            turn_ctx.add_message(role="system", content=f"Relevant knowledge base context:\n{context_text}")


def build_agent(agent_row: AgentModel, db: Session) -> OmniBoundAgent:
    system_prompt = _apply_guardrails(agent_row.system_prompt or "", agent_row)
    return OmniBoundAgent(
        instructions=system_prompt,
        agent_row=agent_row,
        db=db,
        stt=provider_mapping.build_stt(agent_row.stt_primary, agent_row.stt_fallback, agent_row.stt_language),
        llm=provider_mapping.build_llm(agent_row.llm_primary, agent_row.llm_fallback),
        tts=provider_mapping.build_tts(
            agent_row.tts_primary_voice,
            agent_row.tts_fallback_voice,
            agent_row.tts_primary_voice_id,
            agent_row.tts_fallback_voice_id,
        ),
    )


def build_session(agent_row: AgentModel) -> agents.AgentSession:
    """LiveKit's own Silero VAD + semantic turn-detector model replace the custom engine's
    energy/webrtcvad + fixed/dynamic-endpointing heuristics entirely — deliberately not ported,
    per the migration plan (this is one of the concrete gaps the LiveKit engine can close, not a
    behavior to preserve)."""
    return agents.AgentSession(
        vad=silero.VAD.load(),
        turn_detection=inference.TurnDetector(),
    )


async def speak_protected_greeting(session: agents.AgentSession, agent_row: AgentModel, call_id: uuid.UUID) -> str:
    """Plays the agent's greeting with allow_interruptions=False — the LiveKit-engine equivalent
    of the custom engine's CallSession.greeting_in_progress flag (app/routers/telephony.py),
    which disables barge-in entirely for the duration of the opening line. Returns the text
    actually spoken, for the transcript.

    Unlike the custom engine, this doesn't need a separate LLM call to generate a dynamic opening
    line when welcome_message is unset — AgentSession.say() with no text isn't valid, so a static
    fallback greeting is used in that case; wiring in an LLM-generated opening line (matching
    conversation_turn.generate_opening_line's behavior) is a Phase 2 feature-parity item, not
    done in this scaffolding pass."""
    greeting_text = agent_row.welcome_message or "Hello, thanks for taking my call."
    logger.info("[call=%s] LIVEKIT_GREETING_STARTED", call_id)
    handle = session.say(greeting_text, allow_interruptions=False)
    await handle.wait_for_playout()
    logger.info("[call=%s] LIVEKIT_GREETING_DONE", call_id)
    return greeting_text
