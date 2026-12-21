"""Real "Build" + "Judge" for Regression Tests — replaces the previous mock-only screen.

"Build" reuses the exact engine behind the Test Agent's text-chat tab
(app/services/test_reply.py::generate_test_reply) to replay a scenario's saved caller input
against the agent's current published version. "Judge" mirrors the LLM-as-judge pattern already
proven in app/services/post_call_analysis.py::extract_post_call_fields — same provider fallback
loop, same JSON-object parsing, just grading pass/fail instead of extracting fields.
"""

import json
import logging

from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.services.llm_text import get_llm_provider
from app.services import agent_versions
from app.services.test_reply import generate_test_reply

logger = logging.getLogger("regression_testing")


def resolve_effective_agent_for_testing(db: Session, agent: Agent) -> tuple[Agent, int | None]:
    """Resolves the agent's published version (same rule as the Test Agent chat — test what
    callers actually hear, not unsaved draft edits) and detaches the result from `db` so applying
    the published snapshot on top of the row in memory can never be accidentally flushed back to
    the real `agents` table by a later, unrelated `db.commit()` in the same request (e.g. saving
    a scenario's result) — `agent_versions.resolve_effective_agent` mutates and returns the same
    tracked object by design. Call this ONCE per request and reuse the result across every
    scenario being tested. Returns (effective_agent, version_tested)."""
    version_tested = agent.live_version or None
    effective = agent_versions.resolve_effective_agent(db, agent)
    db.expunge(effective)
    return effective, version_tested


def build_actual_reply(effective_agent: Agent, caller_input: str) -> str:
    """Replays `caller_input` as a single-turn conversation against the already-resolved agent
    config. A scenario needs no prior turns — the saved caller input is the entire test."""
    history = [{"role": "user", "content": caller_input}]
    reply, _provider_id = generate_test_reply(effective_agent, caller_input, history)
    return reply


def _build_judge_system_prompt(expected_outcome: str) -> str:
    return (
        "You are a regression-test judge for a phone-call AI agent. You will be given the "
        "caller's question, what a correct answer is expected to contain or do, and the agent's "
        "actual reply. Decide whether the actual reply satisfies the expected outcome.\n\n"
        f'Expected outcome: "{expected_outcome}"\n\n'
        "Rules:\n"
        '- Return a single JSON object with exactly two keys: "pass" (true or false) and '
        '"reason" (one short sentence explaining why), nothing else — no markdown, no code '
        "fences, no commentary.\n"
        "- Judge substance, not exact wording — the reply passes if it genuinely accomplishes "
        "what the expected outcome describes, even with different phrasing.\n"
        "- If the reply is missing something the expected outcome explicitly requires, it fails, "
        "and the reason must name what was missing."
    )


def _parse_judge_output(raw: str) -> tuple[bool, str] | None:
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text[:4].lower() == "json":
            text = text[4:]
    text = text.strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict) or "pass" not in data:
        return None
    return bool(data["pass"]), str(data.get("reason") or "").strip()


def judge_reply(effective_agent: Agent, caller_input: str, expected_outcome: str, actual_reply: str) -> tuple[bool, str]:
    """Returns (passed, reason). If every configured LLM provider fails to grade it, this is
    reported as a failed scenario with a reason explaining that grading itself failed — never
    silently treated as a pass, since an ungraded scenario is not a verified one. Uses the same
    agent's own configured LLM to judge, matching this codebase's existing convention
    (post_call_analysis.py does the same for grading real calls)."""
    system_prompt = _build_judge_system_prompt(expected_outcome)
    user_content = f"Caller said: {caller_input}\n\nAgent replied: {actual_reply}"

    for provider_id in (effective_agent.llm_primary, effective_agent.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(effective_agent.tenant_id, provider_id)
            raw = provider.generate_reply(
                system_prompt=system_prompt,
                messages=[{"role": "user", "content": user_content}],
                temperature=0.0,
                max_tokens=256,
            )
            parsed = _parse_judge_output(raw)
            if parsed is not None:
                return parsed
            logger.warning("Regression judge: provider %s returned unparseable output, trying next", provider_id)
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("Regression judge: provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("Regression judge: provider %s failed, trying next", provider_id)

    return False, "Could not grade this scenario — every configured LLM provider failed."


def run_scenario(effective_agent: Agent, caller_input: str, expected_outcome: str) -> tuple[str, bool, str]:
    """Runs Build then Judge for one scenario against an already-resolved effective agent (see
    resolve_effective_agent_for_testing). Returns (actual_reply, passed, reason)."""
    actual_reply = build_actual_reply(effective_agent, caller_input)
    passed, reason = judge_reply(effective_agent, caller_input, expected_outcome, actual_reply)
    return actual_reply, passed, reason
