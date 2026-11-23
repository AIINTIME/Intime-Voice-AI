import uuid
from datetime import datetime

from app.schemas.base import CamelModel


class EvaluationCriterion(CamelModel):
    id: str
    name: str
    description: str = ""


class EvaluatorCreate(CamelModel):
    name: str
    criteria: list[EvaluationCriterion] = []


class EvaluatorUpdate(CamelModel):
    name: str | None = None
    criteria: list[EvaluationCriterion] | None = None


class EvaluatorOut(CamelModel):
    id: uuid.UUID
    name: str
    criteria: list[EvaluationCriterion]
    created_at: datetime
    updated_at: datetime


class EvaluatorListResponse(CamelModel):
    evaluators: list[EvaluatorOut]


class EvaluationCriterionResult(CamelModel):
    criterion_id: str
    name: str
    passed: bool
    reason: str


class EvaluationResult(CamelModel):
    evaluator_id: uuid.UUID
    evaluator_name: str
    overall_pass: bool
    pass_count: int
    fail_count: int
    criteria: list[EvaluationCriterionResult]
    graded_at: datetime


class GradeCallResponse(CamelModel):
    call_id: uuid.UUID
    result: EvaluationResult


class GradedCallSummary(CamelModel):
    call_id: uuid.UUID
    started_at: datetime
    contact_name: str | None
    overall_pass: bool
    pass_count: int
    fail_count: int
    graded_at: datetime


class EvaluationResultsResponse(CamelModel):
    results: list[GradedCallSummary]
