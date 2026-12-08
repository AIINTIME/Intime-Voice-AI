"""Mock-based logic tests for real Regression Testing (2026-10-14) — confirms "Build" genuinely
reuses the Test Agent chat engine, "Judge" mirrors post_call_analysis.py's LLM-as-judge pattern,
and the agent row mutated by resolve_effective_agent is detached before any later commit in the
same request (the real bug this project has to guard against — see
regression_testing.py::resolve_effective_agent_for_testing's own docstring). No real DB/LLM calls;
mirrors tests/test_recording.py's and tests/test_agent_routing_rules.py's mocking approach.
"""

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from app.models.regression import RegressionScenario
from app.routers import regression as regression_router
from app.services import regression_testing

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


def _agent(**kw):
    defaults = dict(id=uuid.uuid4(), llm_primary="openai-gpt-4o", llm_fallback="openai-gpt-4o-mini", live_version=3)
    defaults.update(kw)
    agent = MagicMock()
    for k, v in defaults.items():
        setattr(agent, k, v)
    return agent


def _scenario(**kw):
    now = datetime.now(timezone.utc)
    defaults = dict(
        id=uuid.uuid4(),
        agent_id=uuid.uuid4(),
        name="Hostel fee question",
        caller_input="How much is the hostel fee?",
        expected_outcome="States the fee and asks for a follow-up date",
        source_call_id=None,
        last_result=None,
        last_actual_reply=None,
        last_reason=None,
        last_run_at=None,
        created_at=now,
        updated_at=now,
    )
    defaults.update(kw)
    scenario = MagicMock(spec=RegressionScenario)
    for k, v in defaults.items():
        setattr(scenario, k, v)
    return scenario


# --- _parse_judge_output -----------------------------------------------------------------------


def test_parse_judge_output_plain_json():
    assert regression_testing._parse_judge_output('{"pass": true, "reason": "good"}') == (True, "good")


def test_parse_judge_output_fenced_json():
    raw = '```json\n{"pass": false, "reason": "missed the date ask"}\n```'
    assert regression_testing._parse_judge_output(raw) == (False, "missed the date ask")


def test_parse_judge_output_invalid_returns_none():
    assert regression_testing._parse_judge_output("not json at all") is None


def test_parse_judge_output_missing_pass_key_returns_none():
    assert regression_testing._parse_judge_output('{"reason": "no pass key"}') is None


# --- judge_reply --------------------------------------------------------------------------------


def test_judge_reply_uses_primary_provider():
    agent = _agent()
    fake_provider = MagicMock()
    fake_provider.generate_reply.return_value = '{"pass": true, "reason": "covers it"}'
    with patch.object(regression_testing, "get_llm_provider", return_value=fake_provider) as mock_get:
        passed, reason = regression_testing.judge_reply(agent, "Q", "expected X", "actual Y")
    assert (passed, reason) == (True, "covers it")
    mock_get.assert_called_once_with(agent.tenant_id, "openai-gpt-4o")


def test_judge_reply_falls_back_to_second_provider_on_failure():
    agent = _agent()
    primary = MagicMock()
    primary.generate_reply.side_effect = RuntimeError("boom")
    fallback = MagicMock()
    fallback.generate_reply.return_value = '{"pass": false, "reason": "missing detail"}'

    with patch.object(regression_testing, "get_llm_provider", side_effect=[primary, fallback]):
        passed, reason = regression_testing.judge_reply(agent, "Q", "expected X", "actual Y")
    assert (passed, reason) == (False, "missing detail")


def test_judge_reply_returns_failed_grade_when_every_provider_fails():
    agent = _agent()
    broken = MagicMock()
    broken.generate_reply.side_effect = RuntimeError("boom")
    with patch.object(regression_testing, "get_llm_provider", return_value=broken):
        passed, reason = regression_testing.judge_reply(agent, "Q", "expected X", "actual Y")
    assert passed is False
    assert "every configured LLM provider failed" in reason


# --- resolve_effective_agent_for_testing --------------------------------------------------------


def test_resolve_effective_agent_for_testing_expunges_the_mutated_row():
    agent = _agent(live_version=5)
    db = MagicMock()

    with patch.object(regression_testing.agent_versions, "resolve_effective_agent", return_value=agent) as mock_resolve:
        effective, version_tested = regression_testing.resolve_effective_agent_for_testing(db, agent)

    mock_resolve.assert_called_once_with(db, agent)
    db.expunge.assert_called_once_with(agent)
    assert effective is agent
    assert version_tested == 5


def test_resolve_effective_agent_for_testing_version_tested_none_when_never_published():
    agent = _agent(live_version=None)
    db = MagicMock()
    with patch.object(regression_testing.agent_versions, "resolve_effective_agent", return_value=agent):
        _effective, version_tested = regression_testing.resolve_effective_agent_for_testing(db, agent)
    assert version_tested is None


# --- build_actual_reply / run_scenario -----------------------------------------------------------


def test_build_actual_reply_passes_single_turn_history():
    agent = _agent()
    with patch.object(regression_testing, "generate_test_reply", return_value=("Here's the fee...", "openai-gpt-4o")) as mock_gen:
        reply = regression_testing.build_actual_reply(agent, "How much is the hostel fee?")
    assert reply == "Here's the fee..."
    call_args = mock_gen.call_args
    assert call_args[0][0] is agent
    assert call_args[0][2] == [{"role": "user", "content": "How much is the hostel fee?"}]


def test_run_scenario_combines_build_and_judge():
    agent = _agent()
    with (
        patch.object(regression_testing, "build_actual_reply", return_value="actual reply") as mock_build,
        patch.object(regression_testing, "judge_reply", return_value=(True, "looks good")) as mock_judge,
    ):
        actual_reply, passed, reason = regression_testing.run_scenario(agent, "Q", "expected")

    mock_build.assert_called_once_with(agent, "Q")
    mock_judge.assert_called_once_with(agent, "Q", "expected", "actual reply")
    assert (actual_reply, passed, reason) == ("actual reply", True, "looks good")


# --- router: build_scenario ----------------------------------------------------------------------


def test_build_scenario_404s_when_scenario_missing():
    db = MagicMock()
    db.get.return_value = None
    with pytest.raises(HTTPException) as exc_info:
        regression_router.build_scenario(uuid.uuid4(), db=db)
    assert exc_info.value.status_code == 404


def test_build_scenario_updates_scenario_fields_on_pass():
    scenario = _scenario(last_result=None)
    agent = _agent()
    db = MagicMock()
    db.get.side_effect = lambda model, id_: scenario if model.__name__ == "RegressionScenario" else agent

    with (
        patch.object(regression_router, "resolve_effective_agent_for_testing", return_value=(agent, 3)),
        patch.object(regression_router, "run_scenario", return_value=("actual reply", True, "matches expectation")),
    ):
        response = regression_router.build_scenario(scenario.id, db=db)

    assert scenario.last_result == "pass"
    assert scenario.last_actual_reply == "actual reply"
    assert scenario.last_reason == "matches expectation"
    assert scenario.last_run_at is not None
    assert response.passed is True
    db.commit.assert_called()


# --- router: run_all_scenarios -------------------------------------------------------------------


def test_run_all_scenarios_400s_when_no_scenarios_saved():
    agent = _agent()
    db = MagicMock()
    db.get.return_value = agent
    db.scalars.return_value.all.return_value = []
    with pytest.raises(HTTPException) as exc_info:
        regression_router.run_all_scenarios(agent.id, db=db)
    assert exc_info.value.status_code == 400


def test_run_all_scenarios_resolves_effective_agent_once_for_the_whole_batch():
    agent = _agent()
    scenarios = [_scenario(agent_id=agent.id), _scenario(agent_id=agent.id, name="Second scenario")]
    db = MagicMock()
    db.get.return_value = agent
    db.scalars.return_value.all.return_value = scenarios
    db.refresh.side_effect = lambda obj: (
        setattr(obj, "id", obj.id or uuid.uuid4()),
        setattr(obj, "created_at", obj.created_at or datetime.now(timezone.utc)),
    )

    with (
        patch.object(
            regression_router, "resolve_effective_agent_for_testing", return_value=(agent, 7)
        ) as mock_resolve,
        patch.object(
            regression_router,
            "run_scenario",
            side_effect=[("reply A", True, "ok"), ("reply B", False, "missing something")],
        ) as mock_run,
    ):
        result = regression_router.run_all_scenarios(agent.id, db=db)

    mock_resolve.assert_called_once()
    assert mock_run.call_count == 2
    assert result.pass_count == 1
    assert result.fail_count == 1
    assert result.version_tested == 7
    assert len(result.results) == 2
    assert result.results[0].result == "pass"
    assert result.results[1].result == "fail"
