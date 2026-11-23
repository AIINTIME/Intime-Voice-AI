import uuid
from datetime import datetime
from typing import Literal

from app.schemas.base import CamelModel

ScenarioResult = Literal["pass", "fail"]


class RegressionScenarioCreate(CamelModel):
    agent_id: uuid.UUID
    name: str
    caller_input: str
    expected_outcome: str
    source_call_id: uuid.UUID | None = None


class RegressionScenarioOut(CamelModel):
    id: uuid.UUID
    agent_id: uuid.UUID
    name: str
    caller_input: str
    expected_outcome: str
    source_call_id: uuid.UUID | None
    last_result: ScenarioResult | None
    last_actual_reply: str | None
    last_reason: str | None
    last_run_at: datetime | None
    created_at: datetime
    updated_at: datetime


class RegressionScenarioListResponse(CamelModel):
    scenarios: list[RegressionScenarioOut]


class BuildScenarioResponse(CamelModel):
    scenario: RegressionScenarioOut
    passed: bool


class RegressionRunResultOut(CamelModel):
    scenario_id: uuid.UUID | None
    scenario_name: str
    result: ScenarioResult
    actual_reply: str
    reason: str


class RegressionRunOut(CamelModel):
    id: uuid.UUID
    agent_id: uuid.UUID
    version_tested: int | None
    triggered_by: str
    pass_count: int
    fail_count: int
    created_at: datetime


class RegressionRunDetail(RegressionRunOut):
    results: list[RegressionRunResultOut]


class RegressionRunListResponse(CamelModel):
    runs: list[RegressionRunOut]
