import time
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.agent import Agent
from app.models.integration import Integration
from app.models.integration_delivery import IntegrationDelivery
from app.schemas.integration import (
    IntegrationCreate,
    IntegrationDeliveryListResponse,
    IntegrationDeliveryOut,
    IntegrationListResponse,
    IntegrationOut,
    IntegrationTestResponse,
    IntegrationUpdate,
)
from app.services import integration_events, secret_box
from app.services.connectors import Connector, ConnectorError, connector_catalog, get_connector
from app.services.tenancy import Context, get_context, get_scoped, require_page, scope, stamp_new
from app.services.webhook_security import WebhookUrlError, validate_webhook_url

# Integrations page. Every route needs a login and the page, and only touches this tenant's integrations (a User: only those
# assigned to or created by them). An integration with no agents listed sends EVERY call of the tenant to its webhook, so
# only an Admin may create, or change, one like that; a User must name agents they can see.
router = APIRouter(prefix="/api/integrations", tags=["integrations"], dependencies=[Depends(require_page("integrations.main"))])

DELIVERY_LOG_LIMIT = 50


def _saved_secret_names(integration: Integration) -> list[str]:
    if integration.kind == "webhook" or not integration.secrets_enc:
        return []
    try:
        return sorted(k for k, v in secret_box.decrypt_json(integration.secrets_enc).items() if v)
    except secret_box.SecretBoxError:
        return []  # key changed / missing: shown as "not saved" so the user re-enters them


def _to_out(db: Session, integration: Integration) -> IntegrationOut:
    agent_ids = [uuid.UUID(a) if not isinstance(a, uuid.UUID) else a for a in (integration.agent_ids or [])]
    agent_names = []
    if agent_ids:
        rows = db.scalars(select(Agent.name).where(Agent.id.in_(agent_ids))).all()
        agent_names = list(rows)
    return IntegrationOut(
        id=integration.id,
        name=integration.name,
        kind=integration.kind,
        url=integration.url,
        headers=integration.headers or [],
        config={k: str(v) for k, v in (integration.config or {}).items()},
        secret_fields_set=_saved_secret_names(integration),
        agent_ids=agent_ids,
        agent_names=agent_names,
        enabled=integration.enabled,
        events=integration.events or [],
        include_transcript=integration.include_transcript,
        include_recording=integration.include_recording,
        signing_secret=integration.signing_secret,
        created_at=integration.created_at,
        updated_at=integration.updated_at,
    )


def _check_agents(db: Session, ctx: Context, agent_ids) -> None:
    """Every named agent must be visible to the caller. A non-Admin must name at least one: "no agents" means every agent."""
    ids = list(agent_ids or [])
    if not ctx.is_admin and not ids:
        raise HTTPException(status_code=403, detail="Only an Admin can set up an integration that covers every agent. Pick the agents it should cover.")
    for agent_id in ids:
        if not get_scoped(db, Agent, agent_id, ctx):
            raise HTTPException(status_code=404, detail="Agent not found")


def _check_url(url: str) -> None:
    try:
        validate_webhook_url(url)
    except WebhookUrlError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


def _connector_or_422(kind: str) -> Connector:
    connector = get_connector(kind)
    if connector is None:
        raise HTTPException(status_code=422, detail=f"Unknown integration type '{kind}'")
    return connector


def _clean_config(connector: Connector, supplied: dict[str, str], base: dict | None = None) -> dict:
    """Only declared, non-secret fields; blanks fall back to the field's default."""
    config = dict(base or {})
    for f in connector.fields:
        if f.secret:
            continue
        if f.name in supplied:
            config[f.name] = str(supplied[f.name]).strip()
        config.setdefault(f.name, f.default)
        if config[f.name] == "" and f.default:
            config[f.name] = f.default
    return config


def _merged_secrets(connector: Connector, supplied: dict[str, str], saved: dict | None = None) -> dict:
    """Saved secrets, overridden by any NON-blank supplied value."""
    secrets = dict(saved or {})
    for f in connector.fields:
        if f.secret and str(supplied.get(f.name, "")).strip():
            secrets[f.name] = str(supplied[f.name]).strip()
    return {f.name: secrets[f.name] for f in connector.fields if f.secret and f.name in secrets}


def _validated(connector: Connector, config: dict, secrets: dict) -> None:
    try:
        connector.validate(config, secrets)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


def _encrypt(secrets: dict) -> str:
    try:
        return secret_box.encrypt_json(secrets)
    except secret_box.SecretBoxError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.get("/connector-kinds")
def list_connector_kinds():
    """The native connectors and the fields each one's form needs — the UI renders from this."""
    return {"kinds": connector_catalog()}


@router.get("", response_model=IntegrationListResponse)
def list_integrations(db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    integrations = db.scalars(scope(select(Integration), Integration, ctx).order_by(Integration.created_at.desc())).all()
    return IntegrationListResponse(integrations=[_to_out(db, i) for i in integrations])


@router.post("", response_model=IntegrationOut, status_code=201)
def create_integration(payload: IntegrationCreate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    _check_agents(db, ctx, payload.agent_ids)
    common = dict(
        name=payload.name,
        agent_ids=[str(a) for a in payload.agent_ids],
        enabled=payload.enabled,
        events=payload.events,
        include_transcript=payload.include_transcript,
        include_recording=payload.include_recording,
    )
    if payload.kind == "webhook":
        if not payload.url.strip():
            raise HTTPException(status_code=422, detail="Webhook URL is required")
        _check_url(payload.url)
        integration = Integration(
            **common,
            kind="webhook",
            url=payload.url.strip(),
            headers=[h.model_dump() for h in payload.headers],
            signing_secret=integration_events.new_signing_secret(),
        )
    else:
        connector = _connector_or_422(payload.kind)
        config = _clean_config(connector, payload.config)
        secrets = _merged_secrets(connector, payload.secrets)
        _validated(connector, config, secrets)
        integration = Integration(
            **common,
            kind=connector.kind,
            url=connector.display_url(config),  # descriptive only — never fetched for connectors
            headers=[],
            config=config,
            secrets_enc=_encrypt(secrets),
        )
    stamp_new(ctx, integration)
    db.add(integration)
    db.commit()
    db.refresh(integration)
    return _to_out(db, integration)


@router.patch("/{integration_id}", response_model=IntegrationOut)
def update_integration(integration_id: uuid.UUID, payload: IntegrationUpdate, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    integration = get_scoped(db, Integration, integration_id, ctx)
    if not integration:
        raise HTTPException(status_code=404, detail="Integration not found")
    if not ctx.is_admin and not (integration.agent_ids or []):
        raise HTTPException(status_code=403, detail="Only an Admin can change an integration that covers every agent.")
    if payload.agent_ids is not None:
        _check_agents(db, ctx, payload.agent_ids)

    if integration.kind == "webhook":
        if payload.url is not None:
            _check_url(payload.url)
            integration.url = payload.url.strip()
        if payload.headers is not None:
            integration.headers = [h.model_dump() for h in payload.headers]
    elif payload.config is not None or payload.secrets is not None:
        connector = _connector_or_422(integration.kind)
        config = _clean_config(connector, payload.config or {}, base=integration.config)
        try:
            saved = secret_box.decrypt_json(integration.secrets_enc)
        except secret_box.SecretBoxError:
            saved = {}  # unreadable (key changed): whatever is supplied must be complete
        secrets = _merged_secrets(connector, payload.secrets or {}, saved)
        _validated(connector, config, secrets)
        integration.config = config
        integration.secrets_enc = _encrypt(secrets)
        integration.url = connector.display_url(config)

    if payload.name is not None:
        integration.name = payload.name
    if payload.agent_ids is not None:
        integration.agent_ids = [str(a) for a in payload.agent_ids]
    if payload.enabled is not None:
        integration.enabled = payload.enabled
    if payload.events is not None:
        integration.events = payload.events
    if payload.include_transcript is not None:
        integration.include_transcript = payload.include_transcript
    if payload.include_recording is not None:
        integration.include_recording = payload.include_recording

    db.commit()
    db.refresh(integration)
    return _to_out(db, integration)


@router.delete("/{integration_id}", status_code=204)
def delete_integration(integration_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    integration = get_scoped(db, Integration, integration_id, ctx)
    if not integration:
        raise HTTPException(status_code=404, detail="Integration not found")
    db.delete(integration)
    db.commit()
    return None


@router.post("/{integration_id}/test", response_model=IntegrationTestResponse)
async def test_integration(integration_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """Webhook: sends a signed SAMPLE `call.ended` event (livemode=false, obviously fake data) through
    exactly the code a real delivery uses, so a green result means the URL, headers and signature path
    all work and n8n/Make/Zapier get a realistic payload to map fields from.
    Connector: logs in / connects with the saved credentials and checks the target, reporting what it
    found. Neither is queued or retried: you see the result immediately."""
    integration = get_scoped(db, Integration, integration_id, ctx)
    if not integration:
        raise HTTPException(status_code=404, detail="Integration not found")

    if integration.kind != "webhook":
        connector = _connector_or_422(integration.kind)
        try:
            secrets = secret_box.decrypt_json(integration.secrets_enc)
        except secret_box.SecretBoxError as e:
            return IntegrationTestResponse(ok=False, latency_ms=0, error=str(e))
        started = time.monotonic()
        try:
            detail = await connector.test(dict(integration.config or {}), secrets)
        except ConnectorError as e:
            return IntegrationTestResponse(ok=False, latency_ms=round((time.monotonic() - started) * 1000), error=e.message)
        except Exception as e:  # never let a bad response shape turn into a 500 on a test click
            return IntegrationTestResponse(ok=False, latency_ms=round((time.monotonic() - started) * 1000), error=f"{type(e).__name__}: {e}"[:300])
        return IntegrationTestResponse(ok=True, status=200, latency_ms=round((time.monotonic() - started) * 1000), body=detail)

    if not integration.signing_secret:
        integration.signing_secret = integration_events.new_signing_secret()
        db.commit()

    result = await integration_events.send_signed(
        url=integration.url,
        headers={h["key"]: h["value"] for h in (integration.headers or []) if h.get("key")},
        secret=integration.signing_secret,
        envelope=integration_events.build_sample_envelope(),
    )
    return IntegrationTestResponse(
        ok=result.ok, status=result.status, latency_ms=result.latency_ms, body=result.body, error=result.error
    )


def _delivery_out(d: IntegrationDelivery) -> IntegrationDeliveryOut:
    return IntegrationDeliveryOut(
        id=d.id,
        event_type=d.event_type,
        call_id=d.call_id,
        status=d.status,
        attempts=d.attempts,
        response_status=d.response_status,
        error=d.error,
        detail=d.detail,
        next_attempt_at=d.next_attempt_at,
        created_at=d.created_at,
        delivered_at=d.delivered_at,
    )


@router.get("/{integration_id}/deliveries", response_model=IntegrationDeliveryListResponse)
def list_deliveries(integration_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    """The most recent deliveries for one integration — what the UI's delivery log shows."""
    if not get_scoped(db, Integration, integration_id, ctx):
        raise HTTPException(status_code=404, detail="Integration not found")
    rows = db.scalars(
        select(IntegrationDelivery)
        .where(IntegrationDelivery.integration_id == integration_id)
        .order_by(IntegrationDelivery.created_at.desc())
        .limit(DELIVERY_LOG_LIMIT)
    ).all()
    return IntegrationDeliveryListResponse(deliveries=[_delivery_out(d) for d in rows])


@router.post("/deliveries/{delivery_id}/retry", response_model=IntegrationDeliveryOut)
def retry_delivery(delivery_id: uuid.UUID, db: Session = Depends(get_db), ctx: Context = Depends(get_context)):
    delivery = get_scoped(db, IntegrationDelivery, delivery_id, ctx)
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found")
    if delivery.status == "success":
        raise HTTPException(status_code=409, detail="This delivery already succeeded")
    integration_events.retry_delivery(delivery)
    db.commit()
    db.refresh(delivery)
    return _delivery_out(delivery)
