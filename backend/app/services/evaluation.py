"""Real call grading — "Evaluations" — replaces the previous mock-only dashboards. An Evaluator
is a reusable rubric (named pass/fail criteria); grading a call means asking an LLM to judge the
real transcript against every criterion at once, mirroring the same LLM-as-judge pattern already
proven in app/services/post_call_analysis.py (field extraction) and
app/services/regression_testing.py (single-scenario judging) — same provider fallback loop, same
JSON-object parsing, just grading a whole transcript against multiple criteria in one call.
"""

import json
import logging
import random
from datetime import datetime, timezone

from app.models.agent import Agent
from app.models.call import Call
from app.models.evaluator import Evaluator
from app.providers.errors import ProviderNotConfigured, ProviderUnknown
from app.services.llm_text import get_llm_provider
from app.schemas.evaluator import EvaluationCriterionResult, EvaluationResult

logger = logging.getLogger("evaluation")


def _transcript_to_text(transcript: list[dict]) -> str:
    lines = []
    for turn in transcript or []:
        role = "Agent" if turn.get("role") == "assistant" else "Caller"
        content = turn.get("content", "")
        if content:
            lines.append(f"{role}: {content}")
    return "\n".join(lines)


def _build_grading_system_prompt(criteria: list[dict]) -> str:
    criteria_lines = [f'- id="{c["id"]}": {c["name"]} — {c.get("description", "")}'.rstrip(" —") for c in criteria]
    return (
        "You are a quality evaluator for a phone-call AI agent. You will be given the full "
        "transcript of a real conversation between an AI agent and a caller, and a list of "
        "pass/fail criteria. Judge the ENTIRE conversation against each criterion.\n\n"
        "Criteria:\n" + "\n".join(criteria_lines) + "\n\n"
        "Rules:\n"
        '- Return a single JSON array with one object per criterion, each with exactly three '
        'keys: "id" (matching the criterion id above), "pass" (true or false), and "reason" '
        "(one short sentence) — nothing else, no markdown, no code fences, no commentary.\n"
        "- Judge based strictly on what is actually in the transcript — never assume anything "
        "that wasn't said.\n"
        "- Include every criterion id exactly once, in any order."
    )


def _parse_grading_output(raw: str, criteria: list[dict]) -> list[EvaluationCriterionResult] | None:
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
    if not isinstance(data, list):
        return None

    by_id = {str(row.get("id")): row for row in data if isinstance(row, dict)}
    name_by_id = {c["id"]: c["name"] for c in criteria}
    results: list[EvaluationCriterionResult] = []
    for criterion in criteria:
        row = by_id.get(criterion["id"])
        if row is None or "pass" not in row:
            return None
        results.append(
            EvaluationCriterionResult(
                criterion_id=criterion["id"],
                name=name_by_id[criterion["id"]],
                passed=bool(row["pass"]),
                reason=str(row.get("reason") or "").strip(),
            )
        )
    return results


def grade_call(agent: Agent, evaluator: Evaluator, transcript: list[dict]) -> dict | None:
    """Returns a real-shaped, already-camelCase dict ready to store on Call.evaluation_result, or
    None if there are no criteria to grade or every configured LLM provider failed to produce a
    usable grading — never a fabricated "pass" when grading itself didn't actually happen."""
    criteria = evaluator.criteria or []
    if not criteria:
        return None

    transcript_text = _transcript_to_text(transcript)
    if not transcript_text.strip():
        return None

    system_prompt = _build_grading_system_prompt(criteria)

    for provider_id in (agent.llm_primary, agent.llm_fallback):
        if not provider_id:
            continue
        try:
            provider = get_llm_provider(agent.tenant_id, provider_id)
            raw = provider.generate_reply(
                system_prompt=system_prompt,
                messages=[{"role": "user", "content": transcript_text}],
                temperature=0.0,
                max_tokens=1024,
            )
            parsed = _parse_grading_output(raw, criteria)
            if parsed is not None:
                pass_count = sum(1 for r in parsed if r.passed)
                fail_count = len(parsed) - pass_count
                result = EvaluationResult(
                    evaluator_id=evaluator.id,
                    evaluator_name=evaluator.name,
                    overall_pass=fail_count == 0,
                    pass_count=pass_count,
                    fail_count=fail_count,
                    criteria=parsed,
                    graded_at=datetime.now(timezone.utc),
                )
                return result.model_dump(by_alias=True, mode="json")
            logger.warning("Evaluation grading: provider %s returned unparseable output, trying next", provider_id)
        except (ProviderNotConfigured, ProviderUnknown):
            logger.warning("Evaluation grading: provider %s not usable, trying next", provider_id)
        except Exception:
            logger.exception("Evaluation grading: provider %s failed, trying next", provider_id)

    logger.warning("Evaluation grading: every configured LLM provider failed for agent %s", agent.id)
    return None


def should_auto_evaluate(agent: Agent, call: Call) -> bool:
    """Whether a just-finished call should be graded automatically — all of: Advanced Analytics
    enabled, auto-evaluate-calls on, a default evaluator actually attached, the call long enough
    to be worth grading, and a random roll against the configured sample percentage. Every check
    fails closed (no grading) rather than open, since grading costs a real LLM call."""
    if not agent.advanced_analytics_enabled or not agent.auto_evaluate_calls:
        return False
    if not agent.default_evaluator_id:
        return False
    if (call.duration_sec or 0) < (agent.evaluation_min_call_duration_sec or 0):
        return False
    sample_percentage = agent.evaluation_sample_percentage if agent.evaluation_sample_percentage is not None else 100
    return random.randint(1, 100) <= sample_percentage
