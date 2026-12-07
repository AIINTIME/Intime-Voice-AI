import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.catalogue import ACTION_BUILD_SCENARIO, ACTION_DELETE_SCENARIO, ACTION_NEW_SCENARIO, ACTION_RUN_SUITE
from app.models.regression import RegressionRun, RegressionRunResult, RegressionScenario
from app.schemas.regression import (
    BuildScenarioResponse,
    RegressionRunDetail,
    RegressionRunListResponse,
    RegressionRunOut,
    RegressionRunResultOut,
    RegressionScenarioCreate,
    RegressionScenarioListResponse,
    RegressionScenarioOut,
)
from app.services.regression_testing import resolve_effective_agent_for_testing, run_scenario
from app.services.tenancy import Context, get_context, get_scoped, require_item, require_page, scope, stamp_new

# Agent Studio page (the Regression Tests tab). The agent must be visible to the caller for every route that names one.
router = APIRouter(prefix="/api/regression", tags=["regression"], dependencies=[Depends(require_page("agent_studio.regression_tests"))])


@router.get("/scenarios", response_model=RegressionScenarioListResponse)
def list_scenarios(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    scenarios = db.scalars(
        scope(select(RegressionScenario), RegressionScenario, ctx)
        .where(RegressionScenario.agent_id == agent_id)
        .order_by(RegressionScenario.created_at.desc())
    ).all()
    return RegressionScenarioListResponse(scenarios=[RegressionScenarioOut.model_validate(s) for s in scenarios])


@router.post("/scenarios", response_model=RegressionScenarioOut, status_code=201, dependencies=[Depends(require_item(ACTION_NEW_SCENARIO))])
def create_scenario(payload: RegressionScenarioCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    agent = get_scoped(db, Agent, payload.agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    scenario = stamp_new(ctx, RegressionScenario(**payload.model_dump()))
    db.add(scenario)
    db.commit()
    db.refresh(scenario)
    return RegressionScenarioOut.model_validate(scenario)


@router.delete("/scenarios/{scenario_id}", status_code=204, dependencies=[Depends(require_item(ACTION_DELETE_SCENARIO))])
def delete_scenario(scenario_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    scenario = get_scoped(db, RegressionScenario, scenario_id, ctx)
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    db.delete(scenario)
    db.commit()
    return None


@router.post("/scenarios/{scenario_id}/build", response_model=BuildScenarioResponse, dependencies=[Depends(require_item(ACTION_BUILD_SCENARIO))])
def build_scenario(scenario_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """"Build" + "Judge" for ONE scenario, on demand — replays its saved caller input through the
    same engine as the Test Agent's text-chat tab against the agent's current published version,
    then grades the fresh reply against the saved expected outcome. Updates the scenario's
    last_* fields so the Suite View's pill reflects this immediately."""
    scenario = get_scoped(db, RegressionScenario, scenario_id, ctx)
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    agent = get_scoped(db, Agent, scenario.agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    effective_agent, _version_tested = resolve_effective_agent_for_testing(db, agent)
    actual_reply, passed, reason = run_scenario(effective_agent, scenario.caller_input, scenario.expected_outcome)

    scenario.last_result = "pass" if passed else "fail"
    scenario.last_actual_reply = actual_reply
    scenario.last_reason = reason
    scenario.last_run_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(scenario)

    return BuildScenarioResponse(scenario=RegressionScenarioOut.model_validate(scenario), passed=passed)


@router.post("/agents/{agent_id}/run", response_model=RegressionRunDetail, dependencies=[Depends(require_item(ACTION_RUN_SUITE))])
def run_all_scenarios(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Runs every saved scenario for this agent in one go — the "Run All" action. Records a
    RegressionRun + one RegressionRunResult per scenario, so Run History can later show exactly
    which agent version was tested and what passed/failed at that point in time."""
    agent = get_scoped(db, Agent, agent_id, ctx)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")

    scenarios = db.scalars(
        scope(select(RegressionScenario), RegressionScenario, ctx)
        .where(RegressionScenario.agent_id == agent_id)
        .order_by(RegressionScenario.created_at)
    ).all()
    if not scenarios:
        raise HTTPException(status_code=400, detail="This agent has no saved scenarios to run yet.")

    effective_agent, version_tested = resolve_effective_agent_for_testing(db, agent)

    run = stamp_new(ctx, RegressionRun(agent_id=agent_id, version_tested=version_tested, triggered_by="Manual", pass_count=0, fail_count=0))
    db.add(run)
    db.flush()

    pass_count = 0
    fail_count = 0
    now = datetime.now(timezone.utc)
    results_out: list[RegressionRunResultOut] = []
    for scenario in scenarios:
        actual_reply, passed, reason = run_scenario(effective_agent, scenario.caller_input, scenario.expected_outcome)

        scenario.last_result = "pass" if passed else "fail"
        scenario.last_actual_reply = actual_reply
        scenario.last_reason = reason
        scenario.last_run_at = now

        result_row = stamp_new(ctx, RegressionRunResult(
            run_id=run.id,
            scenario_id=scenario.id,
            scenario_name_snapshot=scenario.name,
            result="pass" if passed else "fail",
            actual_reply=actual_reply,
            reason=reason,
        ))
        db.add(result_row)
        results_out.append(
            RegressionRunResultOut(
                scenario_id=scenario.id,
                scenario_name=scenario.name,
                result="pass" if passed else "fail",
                actual_reply=actual_reply,
                reason=reason,
            )
        )
        if passed:
            pass_count += 1
        else:
            fail_count += 1

    run.pass_count = pass_count
    run.fail_count = fail_count
    db.commit()
    db.refresh(run)

    return RegressionRunDetail(**RegressionRunOut.model_validate(run).model_dump(), results=results_out)


@router.get("/agents/{agent_id}/runs", response_model=RegressionRunListResponse)
def list_runs(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    runs = db.scalars(
        scope(select(RegressionRun), RegressionRun, ctx)
        .where(RegressionRun.agent_id == agent_id)
        .order_by(RegressionRun.created_at.desc())
    ).all()
    return RegressionRunListResponse(runs=[RegressionRunOut.model_validate(r) for r in runs])


@router.get("/runs/{run_id}", response_model=RegressionRunDetail)
def get_run(run_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    run = get_scoped(db, RegressionRun, run_id, ctx)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    results = db.scalars(scope(select(RegressionRunResult), RegressionRunResult, ctx).where(RegressionRunResult.run_id == run_id)).all()
    results_out = [
        RegressionRunResultOut(
            scenario_id=r.scenario_id,
            scenario_name=r.scenario_name_snapshot,
            result=r.result,
            actual_reply=r.actual_reply,
            reason=r.reason,
        )
        for r in results
    ]
    return RegressionRunDetail(**RegressionRunOut.model_validate(run).model_dump(), results=results_out)
