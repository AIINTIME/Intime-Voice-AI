"""Outbound event delivery for Integrations (n8n / Make / Zapier / any webhook receiver).

How it fits together:
  * Call code calls `emit_call_ended` / `emit_disposition_change` inside its own DB transaction.
    That only INSERTS rows into `integration_deliveries` (an outbox) — one per matching integration —
    so the event commits atomically with the call change and nothing here ever blocks a call.
  * `run_integration_delivery_loop` (started in app/main.py) claims due rows, POSTs each as signed
    JSON, and records the outcome. Failures retry with backoff; the outbox survives restarts.

Every request carries `X-Omnibound-Signature: t=<unix>,v1=<hex>` where v1 is
HMAC-SHA256(signing_secret, "<t>.<raw body>") — receivers recompute it to prove the request is ours
and unmodified. See backend/README.md for a verification snippet.
"""

import asyncio
import hashlib
import hmac
import json
import logging
import secrets
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.agent import Agent
from app.models.call import Call
from app.models.contact import Contact
from app.models.integration import Integration
from app.models.integration_delivery import IntegrationDelivery
from app.services import contact_pii, retention_marker
from app.services.contact_label import contact_label
from app.services.webhook_security import WebhookUrlError, validate_webhook_url

logger = logging.getLogger("integration_events")

EVENT_CALL_ENDED = "call.ended"
EVENT_DISPOSITION_CHANGED = "call.disposition_changed"
EVENT_LEAD_QUALIFIED = "lead.qualified"
EVENT_TYPES = (EVENT_CALL_ENDED, EVENT_DISPOSITION_CHANGED, EVENT_LEAD_QUALIFIED)
# Customer Support events. Kept out of EVENT_TYPES so a NEW integration still defaults to call events only;
# they can be ticked explicitly. Delivered to webhook-kind integrations only (the native connectors
# - Salesforce, SQL ... - map call data and have no use for a ticket).
EVENT_TICKET_CREATED = "ticket.created"
EVENT_TICKET_UPDATED = "ticket.updated"
EVENT_TICKET_COMMENTED = "ticket.commented"
TICKET_EVENT_TYPES = (EVENT_TICKET_CREATED, EVENT_TICKET_UPDATED, EVENT_TICKET_COMMENTED)
ALL_EVENT_TYPES = EVENT_TYPES + TICKET_EVENT_TYPES
QUALIFIED_DISPOSITION = "Qualified Lead"

# Wait before retry N (after attempt N failed). 6 attempts in total, spread over ~14.6 hours.
RETRY_DELAYS_SECONDS = (60, 300, 1800, 7200, 43200)
MAX_ATTEMPTS = len(RETRY_DELAYS_SECONDS) + 1
POLL_INTERVAL_SECONDS = 10
CLAIM_BATCH = 20
# A claimed row is pushed this far into the future, so if the process dies mid-send another worker
# picks it up after the lease instead of the delivery being stuck "pending" forever.
LEASE_SECONDS = 300
RETENTION_DAYS = 30
SEND_TIMEOUT_SECONDS = 10
PURGE_EVERY_SECONDS = 3600


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


# --------------------------------------------------------------------------------------------
# Signing + payloads
# --------------------------------------------------------------------------------------------


def new_signing_secret() -> str:
    return "whsec_" + secrets.token_urlsafe(24)


def sign_body(secret: str, body: bytes, timestamp: int) -> str:
    mac = hmac.new(secret.encode(), f"{timestamp}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={mac}"


def build_envelope(event_type: str, data: dict, *, livemode: bool = True) -> dict:
    return {
        "id": f"evt_{uuid.uuid4().hex}",
        "type": event_type,
        "createdAt": _now().isoformat(),
        "livemode": livemode,
        "data": data,
    }


def build_call_data(db: Session, call: Call, *, include_transcript: bool, previous_disposition: str | None = None) -> dict:
    """The `data` object for a call event. The recording link is NOT added here: it's a short-lived
    presigned URL, so it's generated when the request is actually sent (see _prepare)."""
    agent = db.get(Agent, call.agent_id) if call.agent_id else None
    contact = db.get(Contact, call.contact_id) if call.contact_id else None
    data: dict = {
        "call": {
            "id": str(call.id),
            "direction": call.direction,
            "disposition": call.disposition,
            "startedAt": _iso(call.started_at),
            "endedAt": _iso(call.ended_at),
            "durationSec": call.duration_sec,
            "breachTags": list(call.breach_tags or []),
            "hasRecording": retention_marker.has_recording(call.recording_url),
            "callerName": contact_label(contact, contact_pii.plain_name(contact) if contact else None, call.ad_hoc_caller_name, call.ad_hoc_caller_phone),
            "callerPhone": contact_pii.plain_phone(contact) if contact else call.ad_hoc_caller_phone,
        },
        "agent": {"id": str(agent.id), "name": agent.name} if agent else None,
        "contact": (
            {
                "id": str(contact.id),
                "name": contact_pii.plain_name(contact),
                "phone": contact_pii.plain_phone(contact),
                "email": contact_pii.plain_email(contact),
                "tags": list(contact.tags or []),
                "source": contact.source,
                "client": contact.client,
            }
            if contact
            else None
        ),
        "extractedData": retention_marker.visible(call.extracted_data),
        "evaluation": retention_marker.visible(call.evaluation_result),
    }
    campaign_id = getattr(call, "campaign_id", None)
    if campaign_id:
        from app.models.campaign import Campaign

        campaign = db.get(Campaign, campaign_id)
        if campaign:
            data["campaign"] = {"id": str(campaign.id), "name": campaign.name}
    if previous_disposition is not None:
        data["previousDisposition"] = previous_disposition
    if include_transcript:
        data["transcript"] = retention_marker.visible_transcript(call.transcript)
    return data


def build_sample_envelope() -> dict:
    """What the Test button sends: realistic, clearly fake, and flagged livemode=false so a workflow
    can tell it apart from a real call. Lets n8n/Make/Zapier users map fields from a real shape."""
    now = _now()
    return build_envelope(
        EVENT_CALL_ENDED,
        {
            "call": {
                "id": "00000000-0000-0000-0000-000000000000",
                "direction": "outbound",
                "disposition": "completed",
                "startedAt": _iso(now - timedelta(minutes=3)),
                "endedAt": _iso(now),
                "durationSec": 180,
                "breachTags": [],
                "hasRecording": False,
                "callerName": "Sample Contact",
                "callerPhone": "+910000000000",
            },
            "agent": {"id": "00000000-0000-0000-0000-000000000001", "name": "Sample Agent"},
            "contact": {
                "id": "00000000-0000-0000-0000-000000000002",
                "name": "Sample Contact",
                "phone": "+910000000000",
                "email": "sample@example.com",
                "tags": [],
                "source": "test",
                "client": None,
            },
            "extractedData": {"interested": "yes"},
            "evaluation": None,
        },
        livemode=False,
    )


# --------------------------------------------------------------------------------------------
# Emitting (inside the caller's transaction)
# --------------------------------------------------------------------------------------------


def matching_integrations(db: Session, call: Call, event_type: str) -> list[Integration]:
    """Enabled integrations subscribed to `event_type` whose agent scope includes this call's agent
    (an empty `agent_ids` list means every agent, mirroring the Integrations page)."""
    agent_key = str(call.agent_id) if call.agent_id else None
    matched = []
    # Only the call's OWN tenant's integrations. An integration with no agents listed means "every agent of this tenant",
    # never every agent of the platform: without this filter one tenant's finished call would be delivered to another
    # tenant's webhook. (This runs from background code with a session that is not tied to a tenant, so the filter is explicit.)
    for integration in db.scalars(
        select(Integration).where(Integration.enabled.is_(True), Integration.tenant_id == call.tenant_id)
    ).all():
        if event_type not in (integration.events or []):
            continue
        scoped = integration.agent_ids or []
        if scoped and agent_key not in scoped:
            continue
        matched.append(integration)
    return matched


def emit_call_event(
    db: Session, call: Call, event_type: str, *, previous_disposition: str | None = None, dedupe: bool = False
) -> int:
    """Queues `event_type` for every matching integration. Never commits and never raises: it runs
    in a SAVEPOINT, so a failure here is logged and rolled back without touching the caller's
    transaction (a broken webhook setup must never break call handling). `dedupe=True` makes the
    event fire at most once per (integration, call) — used for call.ended, which several code paths
    can reach for the same call. Returns how many deliveries were queued."""
    try:
        with db.begin_nested():
            queued = 0
            for integration in matching_integrations(db, call, event_type):
                envelope = build_envelope(
                    event_type,
                    build_call_data(
                        db, call, include_transcript=integration.include_transcript, previous_disposition=previous_disposition
                    ),
                )
                stmt = (
                    pg_insert(IntegrationDelivery)
                    .values(
                        tenant_id=integration.tenant_id,  # a raw insert is not stamped by the session: say it
                        integration_id=integration.id,
                        event_type=event_type,
                        call_id=call.id,
                        payload=envelope,
                        dedupe_key=f"{event_type}:{call.id}" if dedupe else None,
                    )
                    .on_conflict_do_nothing(index_elements=["integration_id", "dedupe_key"])
                    .returning(IntegrationDelivery.id)
                )
                # RETURNING (not rowcount, which isn't reliable for ON CONFLICT inserts): a row comes
                # back only if this insert actually happened, i.e. wasn't a de-duplicated repeat.
                if db.execute(stmt).first() is not None:
                    queued += 1
            return queued
    except Exception:
        logger.exception("[call=%s] INTEGRATION_EMIT_FAILED event=%s", getattr(call, "id", None), event_type)
        return 0


def emit_ticket_event(db: Session, event_type: str, data: dict, tenant_id: uuid.UUID) -> int:
    """Queues a ticket.* event for every enabled WEBHOOK integration of `tenant_id` (the ticket's tenant) subscribed to it. Same contract as
    emit_call_event: runs in a SAVEPOINT, never commits, never raises (support must work even if a webhook
    setup is broken). Internal notes must never be put in `data` by the caller."""
    try:
        with db.begin_nested():
            queued = 0
            for integration in db.scalars(
                select(Integration).where(
                    Integration.enabled.is_(True), Integration.kind == "webhook", Integration.tenant_id == tenant_id
                )
            ).all():
                if event_type not in (integration.events or []):
                    continue
                db.add(
                    IntegrationDelivery(
                        tenant_id=integration.tenant_id,
                        integration_id=integration.id,
                        event_type=event_type,
                        payload=build_envelope(event_type, data),
                    )
                )
                queued += 1
            return queued
    except Exception:
        logger.exception("INTEGRATION_EMIT_FAILED event=%s", event_type)
        return 0


def emit_call_ended(db: Session, call: Call) -> int:
    return emit_call_event(db, call, EVENT_CALL_ENDED, dedupe=True)


def emit_disposition_change(db: Session, call: Call, previous_disposition: str | None) -> int:
    """For a user changing a call's disposition (e.g. in Call History). No-op if unchanged. Also
    fires `lead.qualified` when the new disposition is "Qualified Lead"."""
    if previous_disposition == call.disposition:
        return 0
    queued = emit_call_event(db, call, EVENT_DISPOSITION_CHANGED, previous_disposition=previous_disposition)
    if call.disposition == QUALIFIED_DISPOSITION:
        queued += emit_call_event(db, call, EVENT_LEAD_QUALIFIED, previous_disposition=previous_disposition)
    return queued


# --------------------------------------------------------------------------------------------
# Sending
# --------------------------------------------------------------------------------------------


@dataclass
class SendResult:
    status: int | None
    error: str | None
    latency_ms: int
    body: str = ""
    retryable: bool = False

    @property
    def ok(self) -> bool:
        return self.status is not None and 200 <= self.status < 300


async def send_signed(
    *, url: str, headers: dict[str, str], secret: str, envelope: dict, delivery_id: str | None = None
) -> SendResult:
    """One signed POST. The URL is re-validated on every send (a hostname can start resolving to an
    internal address after it was saved). Redirects aren't followed. Our own X-Omnibound-* /
    Content-Type headers win over any user-supplied header of the same name."""
    try:
        await asyncio.to_thread(validate_webhook_url, url)
    except WebhookUrlError as e:
        return SendResult(status=None, error=str(e), latency_ms=0, retryable=False)

    body = json.dumps(envelope, separators=(",", ":"), ensure_ascii=False, default=str).encode()
    request_headers = {
        **headers,
        "Content-Type": "application/json",
        "User-Agent": "Omnibound-Webhooks/1.0",
        "X-Omnibound-Event": envelope["type"],
        "X-Omnibound-Delivery": delivery_id or envelope["id"],
        "X-Omnibound-Signature": sign_body(secret, body, int(time.time())),
    }
    started = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=SEND_TIMEOUT_SECONDS) as client:
            resp = await client.post(url, content=body, headers=request_headers)
    except httpx.HTTPError as e:
        latency = round((time.monotonic() - started) * 1000)
        return SendResult(status=None, error=f"{type(e).__name__}: {e}"[:300], latency_ms=latency, retryable=True)

    latency = round((time.monotonic() - started) * 1000)
    ok = 200 <= resp.status_code < 300
    return SendResult(
        status=resp.status_code,
        error=None if ok else f"HTTP {resp.status_code}",
        latency_ms=latency,
        body=resp.text[:2000],
        # Server trouble and "slow down" are worth retrying; a 400/401/403/404 won't fix itself.
        retryable=not ok and (resp.status_code >= 500 or resp.status_code in (408, 429)),
    )


def decide_after_attempt(attempts_made: int, result: SendResult) -> tuple[str, timedelta | None]:
    """(new status, delay before the next attempt) once attempt number `attempts_made` has finished."""
    if result.ok:
        return "success", None
    if result.retryable and attempts_made < MAX_ATTEMPTS:
        return "pending", timedelta(seconds=RETRY_DELAYS_SECONDS[attempts_made - 1])
    return "failed", None


def retry_delivery(delivery: IntegrationDelivery) -> None:
    """Manual retry from the UI: back to pending, due now, with a fresh attempt budget."""
    delivery.status = "pending"
    delivery.attempts = 0
    delivery.next_attempt_at = _now()
    delivery.error = None
    delivery.delivered_at = None


# --------------------------------------------------------------------------------------------
# Background loop
# --------------------------------------------------------------------------------------------


def _claim_due_ids() -> list[uuid.UUID]:
    """Claims due deliveries. FOR UPDATE SKIP LOCKED makes this safe with several backend workers
    (each row is claimed by exactly one); the lease keeps a crashed send from being lost."""
    db = SessionLocal()
    try:
        now = _now()
        rows = db.scalars(
            select(IntegrationDelivery)
            .where(IntegrationDelivery.status == "pending", IntegrationDelivery.next_attempt_at <= now)
            .order_by(IntegrationDelivery.next_attempt_at)
            .limit(CLAIM_BATCH)
            .with_for_update(skip_locked=True)
        ).all()
        for row in rows:
            row.next_attempt_at = now + timedelta(seconds=LEASE_SECONDS)
        db.commit()
        return [row.id for row in rows]
    finally:
        db.close()


def _prepare(delivery_id: uuid.UUID) -> dict | None:
    """Loads everything the send needs, off the event loop. Returns None if there's nothing to send."""
    db = SessionLocal()
    try:
        delivery = db.get(IntegrationDelivery, delivery_id)
        if delivery is None or delivery.status != "pending":
            return None
        integration = db.get(Integration, delivery.integration_id)
        if integration is None or not integration.enabled:
            delivery.status = "failed"
            delivery.error = "Integration is disabled or was deleted"
            db.commit()
            return None
        if not integration.signing_secret:
            integration.signing_secret = new_signing_secret()
            db.commit()

        envelope = dict(delivery.payload)
        if integration.include_recording and delivery.call_id:
            call = db.get(Call, delivery.call_id)
            if call and retention_marker.has_recording(call.recording_url):
                from app.services.s3_storage import presigned_recording_url

                url = presigned_recording_url(call.recording_url, storage=call.recording_storage, tenant_id=call.tenant_id)
                if url:
                    envelope["data"] = {**envelope["data"], "recordingUrl": url}
        if integration.kind != "webhook":
            return {
                "kind": integration.kind,
                "config": dict(integration.config or {}),
                "secrets_enc": integration.secrets_enc,
                "envelope": envelope,
            }
        return {
            "kind": "webhook",
            "url": integration.url,
            "headers": {h["key"]: h["value"] for h in (integration.headers or []) if h.get("key")},
            "secret": integration.signing_secret,
            "envelope": envelope,
        }
    finally:
        db.close()


async def run_connector(*, kind: str, config: dict, secrets_enc: str | None, envelope: dict) -> SendResult:
    """Runs a native connector (Salesforce, Microsoft 365, Google Drive, SQL) for one event and maps
    its outcome onto the same SendResult the webhook path produces, so retries, backoff and the
    delivery log treat every kind identically. Success carries the connector's short outcome in `body`."""
    from app.services import secret_box
    from app.services.connectors import ConnectorError, get_connector

    connector = get_connector(kind)
    if connector is None:
        return SendResult(status=None, error=f"Unknown connector '{kind}'", latency_ms=0, retryable=False)
    try:
        secrets = secret_box.decrypt_json(secrets_enc)
    except secret_box.SecretBoxError as e:
        return SendResult(status=None, error=str(e), latency_ms=0, retryable=False)

    started = time.monotonic()
    try:
        detail = await connector.handle(config, secrets, envelope)
    except ConnectorError as e:
        return SendResult(status=None, error=e.message[:500], latency_ms=round((time.monotonic() - started) * 1000), retryable=e.retryable)
    except Exception as e:  # a bug or an unexpected response shape — don't hammer the target with retries
        logger.exception("CONNECTOR_CRASHED kind=%s", kind)
        return SendResult(status=None, error=f"{type(e).__name__}: {e}"[:300], latency_ms=round((time.monotonic() - started) * 1000), retryable=False)
    return SendResult(status=200, error=None, latency_ms=round((time.monotonic() - started) * 1000), body=detail)


def _record_result(delivery_id: uuid.UUID, result: SendResult) -> None:
    db = SessionLocal()
    try:
        delivery = db.get(IntegrationDelivery, delivery_id)
        if delivery is None:
            return
        delivery.attempts += 1
        delivery.response_status = result.status
        delivery.error = result.error
        status, delay = decide_after_attempt(delivery.attempts, result)
        delivery.status = status
        if status == "success":
            delivery.delivered_at = _now()
            # What a connector did ("Task logged on Lead …") — for webhooks this is just the
            # receiver's short reply, which is harmless and occasionally useful.
            delivery.detail = (result.body or None) and result.body[:500]
        elif status == "pending" and delay is not None:
            delivery.next_attempt_at = _now() + delay
        db.commit()
        logger.info(
            "INTEGRATION_DELIVERY id=%s event=%s attempt=%s -> %s (http=%s err=%s)",
            delivery_id, delivery.event_type, delivery.attempts, status, result.status, result.error,
        )
    finally:
        db.close()


async def _process_delivery(delivery_id: uuid.UUID) -> None:
    job = await asyncio.to_thread(_prepare, delivery_id)
    if job is None:
        return
    if job["kind"] == "webhook":
        result = await send_signed(
            url=job["url"], headers=job["headers"], secret=job["secret"], envelope=job["envelope"], delivery_id=str(delivery_id)
        )
    else:
        result = await run_connector(
            kind=job["kind"], config=job["config"], secrets_enc=job["secrets_enc"], envelope=job["envelope"]
        )
    await asyncio.to_thread(_record_result, delivery_id, result)


def _purge_old() -> None:
    db = SessionLocal()
    try:
        db.execute(delete(IntegrationDelivery).where(IntegrationDelivery.created_at < _now() - timedelta(days=RETENTION_DAYS)))
        db.commit()
    finally:
        db.close()


async def run_integration_delivery_loop() -> None:
    last_purge = 0.0
    while True:
        try:
            ids = await asyncio.to_thread(_claim_due_ids)
            if ids:
                results = await asyncio.gather(*(_process_delivery(i) for i in ids), return_exceptions=True)
                for delivery_id, outcome in zip(ids, results):
                    if isinstance(outcome, Exception):
                        logger.error("INTEGRATION_DELIVERY_CRASHED id=%s", delivery_id, exc_info=outcome)
            if time.monotonic() - last_purge > PURGE_EVERY_SECONDS:
                await asyncio.to_thread(_purge_old)
                last_purge = time.monotonic()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("INTEGRATION_DELIVERY_LOOP_ERROR")
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
