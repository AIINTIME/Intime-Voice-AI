import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.models.evaluator import Evaluator
from app.schemas.evaluator import (
    EvaluationResultsResponse,
    EvaluatorCreate,
    EvaluatorListResponse,
    EvaluatorOut,
    EvaluatorUpdate,
    GradeCallResponse,
    GradedCallSummary,
)
from app.services import contact_pii, retention_marker
from app.services.evaluation import grade_call
from app.services.tenancy import Context, get_context, get_scoped, require_any_page, scope, stamp_new

# Every route needs a login and only touches this tenant's evaluators (a User: only those assigned to or created by them).
# Reading the list is also allowed from Agent Studio (the agent builder picks a default evaluator); everything else needs
# the Evaluations page.
router = APIRouter(prefix="/api/evaluators", tags=["evaluators"], dependencies=[Depends(get_context)])
_EVALUATIONS = [Depends(require_any_page("evaluations.evaluators"))]
_EVAL_RESULTS = [Depends(require_any_page("evaluations.results"))]
# The list of evaluators is also read by the Results tab and by the agent builder (to pick evaluators).
_READ = [Depends(require_any_page("evaluations.evaluators", "evaluations.results", "agent_studio.agents"))]


def _assign_criterion_ids(criteria: list[dict]) -> list[dict]:
    """Every criterion needs a stable id that survives renames (a graded Call's
    evaluation_result refers back to it) — assign one the first time a criterion is saved
    without one, same "server assigns the stable id" approach as nothing in this schema needs
    client-generated ids to be trustworthy."""
    result = []
    for c in criteria:
        c = dict(c)
        if not c.get("id"):
            c["id"] = uuid.uuid4().hex[:12]
        result.append(c)
    return result


@router.get("", response_model=EvaluatorListResponse, dependencies=_READ)
def list_evaluators(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    evaluators = db.scalars(scope(select(Evaluator), Evaluator, ctx).order_by(Evaluator.created_at.desc())).all()
    return EvaluatorListResponse(evaluators=[EvaluatorOut.model_validate(e) for e in evaluators])


@router.post("", response_model=EvaluatorOut, status_code=201, dependencies=_EVALUATIONS)
def create_evaluator(payload: EvaluatorCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    evaluator = stamp_new(
        ctx, Evaluator(name=payload.name, criteria=_assign_criterion_ids([c.model_dump() for c in payload.criteria]))
    )
    db.add(evaluator)
    db.commit()
    db.refresh(evaluator)
    return EvaluatorOut.model_validate(evaluator)


@router.patch("/{evaluator_id}", response_model=EvaluatorOut, dependencies=_EVALUATIONS)
def update_evaluator(evaluator_id: uuid.UUID, payload: EvaluatorUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    evaluator = get_scoped(db, Evaluator, evaluator_id, ctx)
    if not evaluator:
        raise HTTPException(status_code=404, detail="Evaluator not found")

    if payload.name is not None:
        evaluator.name = payload.name
    if payload.criteria is not None:
        evaluator.criteria = _assign_criterion_ids([c.model_dump() for c in payload.criteria])

    db.commit()
    db.refresh(evaluator)
    return EvaluatorOut.model_validate(evaluator)


@router.delete("/{evaluator_id}", status_code=204, dependencies=_EVALUATIONS)
def delete_evaluator(evaluator_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    evaluator = get_scoped(db, Evaluator, evaluator_id, ctx)
    if not evaluator:
        raise HTTPException(status_code=404, detail="Evaluator not found")
    db.delete(evaluator)
    db.commit()
    return None


@router.post("/{evaluator_id}/grade-call/{call_id}", response_model=GradeCallResponse, dependencies=_EVALUATIONS)
def grade_call_now(evaluator_id: uuid.UUID, call_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Manually grade one real past call against this evaluator, on demand — useful for testing
    a rubric or backfilling a call that predates auto-evaluation being enabled."""
    evaluator = get_scoped(db, Evaluator, evaluator_id, ctx)
    if not evaluator:
        raise HTTPException(status_code=404, detail="Evaluator not found")
    call = get_scoped(db, Call, call_id, ctx)
    if not call:
        raise HTTPException(status_code=404, detail="Call not found")
    if not call.transcript or retention_marker.is_marker(call.transcript):
        raise HTTPException(status_code=400, detail="This call has no transcript to grade.")
    agent = db.get(Agent, call.agent_id) if call.agent_id else None
    if not agent:
        raise HTTPException(status_code=400, detail="This call has no agent to grade with.")

    result = grade_call(agent, evaluator, call.transcript)
    if result is None:
        raise HTTPException(
            status_code=502, detail="Grading failed — every configured LLM provider failed, or this evaluator has no criteria."
        )

    call.evaluation_result = result
    db.commit()
    return GradeCallResponse(call_id=call.id, result=result)


@router.get("/results", response_model=EvaluationResultsResponse, dependencies=_EVAL_RESULTS)
def list_results(agent_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Recent graded calls for one agent — the real "Results" view, replacing the old mock
    Quality & Analysis dashboard."""
    if not get_scoped(db, Agent, agent_id, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")
    calls = db.scalars(
        scope(select(Call), Call, ctx)
        .where(Call.agent_id == agent_id, Call.evaluation_result.is_not(None))
        .order_by(Call.started_at.desc())
        .limit(100)
    ).all()

    results = []
    for call in calls:
        contact = db.get(Contact, call.contact_id) if call.contact_id else None
        evaluation = call.evaluation_result
        if not isinstance(evaluation, dict):  # cleaned by the data retention job (retention_marker): nothing to summarise
            continue
        graded_at_raw = evaluation.get("gradedAt")
        graded_at = datetime.fromisoformat(graded_at_raw) if graded_at_raw else datetime.now(timezone.utc)
        results.append(
            GradedCallSummary(
                call_id=call.id,
                started_at=call.started_at,
                contact_name=contact_pii.plain_name(contact) if contact else None,
                overall_pass=bool(evaluation.get("overallPass")),
                pass_count=int(evaluation.get("passCount") or 0),
                fail_count=int(evaluation.get("failCount") or 0),
                graded_at=graded_at,
            )
        )
    return EvaluationResultsResponse(results=results)
