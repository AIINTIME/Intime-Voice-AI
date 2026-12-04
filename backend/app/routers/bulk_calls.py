import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.agent import Agent
from app.models.scheduled_call import ScheduledCall
from app.schemas.bulk_call import (
    BulkCallResponse,
    BulkCallRowResult,
    BulkCallRowValidation,
    BulkCallValidationResponse,
    CountryListResponse,
    CountryOut,
)
from app.services.bulk_call_csv import ACCEPTED_PHONE_HEADERS, inspect_headers, parse_bulk_call_csv
from app.services.campaign_csv import MAX_CSV_BYTES
from app.services.call_context import ad_hoc_context
from app.services.call_guard import reap_stale_active_call
from app.services.livekit_inbound import resolve_outbound_caller_number
from app.services.phone_validation import COUNTRY_RULES, validate_phone_for_country
from app.routers.scheduled_calls import dial_or_queue
from app.services.tenancy import Context, get_context, get_scoped, require_any_page

# Call History page (the Bulk Call from CSV dialog). Every route needs a login and the page; the agent used must be one the
# caller can see.
router = APIRouter(
    prefix="/api/outbound",
    tags=["bulk-calls"],
    dependencies=[Depends(get_context), Depends(require_any_page("call_history.bulk_and_scheduled"))],
)


@router.get("/countries", response_model=CountryListResponse)
def list_countries():
    return CountryListResponse(
        countries=[CountryOut(iso=r.iso, name=r.name, dial_code=r.dial_code) for r in COUNTRY_RULES]
    )


def _read_rows_or_400(file: UploadFile) -> list[dict]:
    """Reads the upload and returns its rows, or raises a 400 whose message says what is wrong with the FILE
    (unreadable, too big, empty, or no phone column) — instead of one identical "phone is missing" error per row."""
    data = file.file.read(MAX_CSV_BYTES + 1)
    if len(data) > MAX_CSV_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"That file is larger than {MAX_CSV_BYTES // (1024 * 1024)}MB. Split it into smaller files.",
        )
    try:
        headers, has_phone = inspect_headers(data)
        rows = parse_bulk_call_csv(data)
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=400,
            detail="Couldn't read that file. In Excel use Save As, then CSV UTF-8 (Comma delimited), and try again.",
        )
    if not headers:
        raise HTTPException(
            status_code=400,
            detail="That file is empty. The first line must be the column names, for example: phone,name,email,tags.",
        )
    if not has_phone:
        raise HTTPException(
            status_code=400,
            detail=(
                "No phone column found. The first line of the file must name it, for example: "
                f"{', '.join(ACCEPTED_PHONE_HEADERS)}. Columns found in your file: {', '.join(headers)}."
            ),
        )
    if not rows:
        raise HTTPException(status_code=400, detail="That file has a header line but no rows to call.")
    return rows


def _validate_rows(rows: list[dict], country: str) -> list[BulkCallRowValidation]:
    results: list[BulkCallRowValidation] = []
    for i, row in enumerate(rows):
        phone = row.get("phone") or ""
        is_valid, normalized, error = validate_phone_for_country(phone, country)
        results.append(
            BulkCallRowValidation(
                row_index=i, phone=normalized or phone, name=row.get("name"), valid=is_valid, error=error
            )
        )
    return results


@router.post("/bulk-validate", response_model=BulkCallValidationResponse)
def bulk_validate(file: UploadFile, country: str = Form(...)):
    """Parses + validates the CSV against the selected country. Places no calls — this is purely
    the preview step the frontend's modal shows before the user confirms.

    Plain def (not async def) — FastAPI then runs this route in its thread pool, off the main
    event loop. See place_bulk_calls below for why this matters."""
    rows = _read_rows_or_400(file)
    results = _validate_rows(rows, country)
    return BulkCallValidationResponse(all_valid=all(r.valid for r in results), results=results)


@router.post("/bulk-call", response_model=BulkCallResponse)
def place_bulk_calls(
    file: UploadFile,
    country: str = Form(...),
    agent_id: str = Form(...),
    db: Session = Depends(get_db),
    ctx: Context = Depends(get_context),
):
    """Re-parses and re-validates the file itself rather than trusting a client-held validation
    result from an earlier /bulk-validate request — if ANY row is invalid, zero calls are placed
    (confirmed product decision: block the whole batch rather than skip bad rows). None of these
    rows are ever saved as Contact records; they're only ever reflected on the Calls page via
    Call.ad_hoc_caller_name/ad_hoc_caller_phone (see dial_or_queue in scheduled_calls.py).

    At or under settings.bulk_call_sync_threshold rows, every row is dialed immediately in this
    same request via dial_or_queue, same as always — real placed/failed feedback returned right
    away. Above it, every row is queued as a pending ScheduledCall instead and this request returns
    immediately; the scheduler poller dials them over the following minutes. See that setting's own
    comment for why — a large-enough file dialing inline would keep this request open long enough
    to trip a reverse-proxy timeout.

    Plain def (not async def) — dial_or_queue() below ultimately calls
    livekit_dispatch.place_call_sync(), which internally does asyncio.run(). That's only safe when
    nothing is already running on the event loop in this thread; FastAPI runs a plain def route in
    its thread pool, off the event loop, which is what makes it safe here (the same reason
    scheduled_calls.py::schedule_calls is also a plain def route). Making this route async def
    would run it directly ON the event loop, and asyncio.run() would then raise "cannot be called
    from a running event loop" for every row — this was a real, shipped bug, not a hypothetical."""
    try:
        agent_uuid = uuid.UUID(agent_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid agentId")
    if not get_scoped(db, Agent, agent_uuid, ctx):
        raise HTTPException(status_code=404, detail="Agent not found")

    rows = _read_rows_or_400(file)
    validations = _validate_rows(rows, country)
    if not all(v.valid for v in validations):
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Some rows in this file aren't valid — fix them and re-upload before calling.",
                "results": [v.model_dump(by_alias=True) for v in validations],
            },
        )

    from_number = resolve_outbound_caller_number(db, agent_uuid)
    if from_number is None:
        raise HTTPException(
            status_code=400,
            detail="This agent has no outbound phone number assigned. Add one under "
            "Telephony → Agent Mapping before placing outbound calls.",
        )

    reap_stale_active_call(db)

    # Above the sync threshold, dialing every row inline (1 call/sec, plus each real LiveKit round
    # trip) would keep this one HTTP request open long enough to trip a reverse-proxy timeout — a
    # 371-row file did exactly that (a real nginx 504, not a bug in the dialing logic). Queuing
    # instead reuses the exact same pending-ScheduledCall shape and the already-running scheduler
    # poller (app/services/scheduler.py) that today's "no free slot" overflow case already relies
    # on, so large batches dial out automatically over the following minutes with no risk of this
    # request ever blocking that long. See settings.bulk_call_sync_threshold's own comment.
    if len(rows) > settings.bulk_call_sync_threshold:
        now = datetime.now(timezone.utc)
        results: list[BulkCallRowResult] = []
        for i, row in enumerate(rows):
            validation = validations[i]
            scheduled_call = ScheduledCall(
                contact_id=None,
                agent_id=agent_uuid,
                scheduled_by_user_id=ctx.user.id,
                phone=validation.phone,
                caller_name=row.get("name"),
                caller_phone=validation.phone,
                context=ad_hoc_context(row.get("email"), row.get("custom")),
                scheduled_at=now,
                status="pending",
            )
            db.add(scheduled_call)
            db.flush()
            results.append(
                BulkCallRowResult(
                    row_index=i,
                    phone=validation.phone,
                    name=row.get("name"),
                    status="queued",
                    call_id=None,
                    scheduled_call_id=scheduled_call.id,
                    error=None,
                )
            )
        db.commit()
        return BulkCallResponse(results=results)

    results = []
    dialed_this_request = 0
    for i, row in enumerate(rows):
        validation = validations[i]
        result, dialed_this_request = dial_or_queue(
            db,
            agent_id=agent_uuid,
            from_number=from_number,
            phone=validation.phone,
            contact_id=None,
            caller_name=row.get("name"),
            immediate=True,
            scheduled_at=None,
            dialed_this_request=dialed_this_request,
            context=ad_hoc_context(row.get("email"), row.get("custom")),
        )
        results.append(
            BulkCallRowResult(
                row_index=i,
                phone=validation.phone,
                name=row.get("name"),
                status=result.status,
                call_id=result.call_id,
                scheduled_call_id=result.scheduled_call_id,
                error=result.error,
            )
        )

    db.commit()
    return BulkCallResponse(results=results)
