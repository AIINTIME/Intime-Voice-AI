"""Mock-based logic tests for real Evaluations (2026-10-14) — confirms grading reuses the same
LLM-as-judge pattern as regression_testing.py/post_call_analysis.py, never fabricates a pass when
grading itself fails, and should_auto_evaluate's gating (Advanced Analytics, auto-evaluate,
attached evaluator, min duration, sample %) all fail closed. No real DB/LLM calls.
"""

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from app.models.evaluator import Evaluator
from app.routers import evaluators as evaluators_router
from app.services import evaluation

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


def _agent(**kw):
    defaults = dict(
        id=uuid.uuid4(),
        llm_primary="openai-gpt-4o",
        llm_fallback="openai-gpt-4o-mini",
        advanced_analytics_enabled=True,
        auto_evaluate_calls=True,
        default_evaluator_id=uuid.uuid4(),
        evaluation_min_call_duration_sec=10,
        evaluation_sample_percentage=100,
    )
    defaults.update(kw)
    agent = MagicMock()
    for k, v in defaults.items():
        setattr(agent, k, v)
    return agent


def _call(**kw):
    defaults = dict(id=uuid.uuid4(), agent_id=uuid.uuid4(), duration_sec=60, transcript=[{"role": "user", "content": "hi"}])
    defaults.update(kw)
    call = MagicMock()
    for k, v in defaults.items():
        setattr(call, k, v)
    return call


def _evaluator(**kw):
    now = datetime.now(timezone.utc)
    defaults = dict(
        id=uuid.uuid4(),
        name="Admissions Quality",
        criteria=[
            {"id": "c1", "name": "Confirmed name", "description": "Did the agent confirm the caller's name?"},
            {"id": "c2", "name": "Mentioned fee", "description": "Did the agent mention the hostel fee?"},
        ],
        created_at=now,
        updated_at=now,
    )
    defaults.update(kw)
    ev = MagicMock(spec=Evaluator)
    for k, v in defaults.items():
        setattr(ev, k, v)
    return ev


TRANSCRIPT = [
    {"role": "user", "content": "How much is the hostel fee?"},
    {"role": "assistant", "content": "The hostel fee is 50000 rupees per semester."},
]


# --- grade_call -----------------------------------------------------------------------------


def test_grade_call_returns_none_when_evaluator_has_no_criteria():
    agent = _agent()
    evaluator = _evaluator(criteria=[])
    assert evaluation.grade_call(agent, evaluator, TRANSCRIPT) is None


def test_grade_call_returns_none_for_empty_transcript():
    agent = _agent()
    evaluator = _evaluator()
    assert evaluation.grade_call(agent, evaluator, []) is None


def test_grade_call_parses_real_grading_output():
    agent = _agent()
    evaluator = _evaluator()
    fake_provider = MagicMock()
    fake_provider.generate_reply.return_value = (
        '[{"id": "c1", "pass": false, "reason": "never asked for a name"},'
        ' {"id": "c2", "pass": true, "reason": "stated the fee clearly"}]'
    )
    with patch.object(evaluation, "get_llm_provider", return_value=fake_provider):
        result = evaluation.grade_call(agent, evaluator, TRANSCRIPT)

    assert result is not None
    assert result["overallPass"] is False
    assert result["passCount"] == 1
    assert result["failCount"] == 1
    assert len(result["criteria"]) == 2
    assert result["criteria"][0]["criterionId"] == "c1"
    assert result["criteria"][0]["passed"] is False
    assert result["criteria"][1]["passed"] is True


def test_grade_call_all_pass_means_overall_pass():
    agent = _agent()
    evaluator = _evaluator()
    fake_provider = MagicMock()
    fake_provider.generate_reply.return_value = (
        '[{"id": "c1", "pass": true, "reason": "ok"}, {"id": "c2", "pass": true, "reason": "ok"}]'
    )
    with patch.object(evaluation, "get_llm_provider", return_value=fake_provider):
        result = evaluation.grade_call(agent, evaluator, TRANSCRIPT)
    assert result["overallPass"] is True


def test_grade_call_returns_none_when_every_provider_fails():
    agent = _agent()
    evaluator = _evaluator()
    broken = MagicMock()
    broken.generate_reply.side_effect = RuntimeError("boom")
    with patch.object(evaluation, "get_llm_provider", return_value=broken):
        result = evaluation.grade_call(agent, evaluator, TRANSCRIPT)
    assert result is None


def test_grade_call_falls_back_when_output_is_missing_a_criterion():
    agent = _agent()
    evaluator = _evaluator()
    primary = MagicMock()
    primary.generate_reply.return_value = '[{"id": "c1", "pass": true, "reason": "ok"}]'  # missing c2
    fallback = MagicMock()
    fallback.generate_reply.return_value = (
        '[{"id": "c1", "pass": true, "reason": "ok"}, {"id": "c2", "pass": false, "reason": "missing"}]'
    )
    with patch.object(evaluation, "get_llm_provider", side_effect=[primary, fallback]):
        result = evaluation.grade_call(agent, evaluator, TRANSCRIPT)
    assert result["passCount"] == 1
    assert result["failCount"] == 1


# --- should_auto_evaluate ---------------------------------------------------------------------


def test_should_auto_evaluate_true_when_everything_enabled():
    agent = _agent(evaluation_sample_percentage=100)
    call = _call(duration_sec=60)
    assert evaluation.should_auto_evaluate(agent, call) is True


def test_should_auto_evaluate_false_when_advanced_analytics_disabled():
    agent = _agent(advanced_analytics_enabled=False)
    call = _call()
    assert evaluation.should_auto_evaluate(agent, call) is False


def test_should_auto_evaluate_false_when_auto_evaluate_calls_off():
    agent = _agent(auto_evaluate_calls=False)
    call = _call()
    assert evaluation.should_auto_evaluate(agent, call) is False


def test_should_auto_evaluate_false_when_no_evaluator_attached():
    agent = _agent(default_evaluator_id=None)
    call = _call()
    assert evaluation.should_auto_evaluate(agent, call) is False


def test_should_auto_evaluate_false_when_call_too_short():
    agent = _agent(evaluation_min_call_duration_sec=60)
    call = _call(duration_sec=10)
    assert evaluation.should_auto_evaluate(agent, call) is False


def test_should_auto_evaluate_false_when_sample_percentage_zero():
    agent = _agent(evaluation_sample_percentage=0)
    call = _call()
    assert evaluation.should_auto_evaluate(agent, call) is False


# --- router: grade_call_now -------------------------------------------------------------------


def test_grade_call_now_400s_when_no_transcript():
    evaluator = _evaluator()
    call = _call(transcript=None)
    db = MagicMock()
    db.get.side_effect = lambda model, id_: evaluator if model.__name__ == "Evaluator" else call
    with pytest.raises(HTTPException) as exc_info:
        evaluators_router.grade_call_now(evaluator.id, call.id, db=db)
    assert exc_info.value.status_code == 400


def test_grade_call_now_502s_when_grading_fails():
    evaluator = _evaluator()
    call = _call()
    agent = _agent()
    db = MagicMock()

    def get_side_effect(model, id_):
        if model.__name__ == "Evaluator":
            return evaluator
        if model.__name__ == "Call":
            return call
        return agent

    db.get.side_effect = get_side_effect
    with patch.object(evaluators_router, "grade_call", return_value=None):
        with pytest.raises(HTTPException) as exc_info:
            evaluators_router.grade_call_now(evaluator.id, call.id, db=db)
    assert exc_info.value.status_code == 502


def test_grade_call_now_saves_result_on_success():
    evaluator = _evaluator()
    call = _call()
    agent = _agent()
    db = MagicMock()

    def get_side_effect(model, id_):
        if model.__name__ == "Evaluator":
            return evaluator
        if model.__name__ == "Call":
            return call
        return agent

    db.get.side_effect = get_side_effect
    fake_result = {
        "overallPass": True,
        "passCount": 2,
        "failCount": 0,
        "criteria": [],
        "evaluatorId": str(evaluator.id),
        "evaluatorName": evaluator.name,
        "gradedAt": datetime.now(timezone.utc).isoformat(),
    }
    with patch.object(evaluators_router, "grade_call", return_value=fake_result):
        response = evaluators_router.grade_call_now(evaluator.id, call.id, db=db)

    assert call.evaluation_result == fake_result
    assert response.result.model_dump(by_alias=True)["passCount"] == 2
    assert response.result.overall_pass is True
    db.commit.assert_called_once()
