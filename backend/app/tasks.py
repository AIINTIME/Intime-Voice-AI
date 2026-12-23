"""Celery task bodies. Each one is a thin wrapper around a tick/claim function that already existed
in app/services/* for the old asyncio loops (app/main.py used to run these as asyncio.create_task
background loops; see app/celery_app.py's docstring for why they moved here) — the underlying logic
is unchanged, only what drives it.
"""

import asyncio
import logging
import uuid

from celery.exceptions import SoftTimeLimitExceeded
from sqlalchemy.exc import InterfaceError, OperationalError

from app.celery_app import celery_app
from app.config import settings
from app.services.campaign_runner import tick as _campaign_tick
from app.services.integration_events import _claim_due_ids, _process_delivery, _purge_old
from app.services.scheduler import _place_due_calls

logger = logging.getLogger("celery_tasks")


@celery_app.task(name="app.tasks.run_scheduler_tick")
def run_scheduler_tick() -> None:
    _place_due_calls()


@celery_app.task(name="app.tasks.run_campaign_tick")
def run_campaign_tick() -> None:
    _campaign_tick()


@celery_app.task(name="app.tasks.dispatch_due_integration_deliveries")
def dispatch_due_integration_deliveries() -> None:
    # One child task per delivery (not one big loop in this task) so deliveries still run
    # concurrently against each other, same as the old loop's asyncio.gather(...) did.
    for delivery_id in _claim_due_ids():
        process_integration_delivery.delay(str(delivery_id))


@celery_app.task(name="app.tasks.process_integration_delivery")
def process_integration_delivery(delivery_id: str) -> None:
    try:
        asyncio.run(_process_delivery(uuid.UUID(delivery_id)))
    except Exception:
        logger.error("INTEGRATION_DELIVERY_CRASHED id=%s", delivery_id, exc_info=True)


@celery_app.task(name="app.tasks.purge_old_integration_deliveries")
def purge_old_integration_deliveries() -> None:
    _purge_old()


@celery_app.task(name="app.tasks.ensure_tenant_attachment_folders")
def ensure_tenant_attachment_folders() -> None:
    """Creates the ticket attachment folders of any tenant that has none (new tenants, whichever app created them)."""
    from app.database import SessionLocal
    from app.services import tenant_folders

    db = SessionLocal()
    try:
        tenant_folders.reconcile(db)
    except Exception:
        logger.error("TENANT_FOLDER_RECONCILE_CRASHED", exc_info=True)
    finally:
        db.close()


@celery_app.task(name="app.tasks.check_vobiz_phone_lapses")
def check_vobiz_phone_lapses() -> None:
    """A number that lapsed at Vobiz's own end (non-renewal, non-payment, a carrier-side block) without anyone
    touching this app. See app/services/phone_lapse.py for what this does and deliberately does not do."""
    from app.database import SessionLocal
    from app.services import phone_lapse

    db = SessionLocal()
    try:
        lapsed = phone_lapse.check_vobiz_lapses(db)
        if lapsed:
            logger.info("VOBIZ_LAPSE_CHECK lapsed=%s", lapsed)
    except Exception:
        logger.error("VOBIZ_LAPSE_CHECK_CRASHED", exc_info=True)
    finally:
        db.close()


@celery_app.task(name="app.tasks.sweep_expired_kb_recycle_bin")
def sweep_expired_kb_recycle_bin() -> None:
    """Auto-purges Knowledge Bases that have sat in a company's own recycle bin longer than
    KB_RECYCLE_BIN_AUTO_PURGE_DAYS (app/services/recycle_bin.py::sweep_expired_kb). A no-op while that setting is
    0 (the default)."""
    from app.services import recycle_bin

    try:
        purged = asyncio.run(recycle_bin.sweep_expired_kb())
        if purged:
            logger.info("RECYCLE_BIN_AUTO_PURGE_SWEEP purged=%s", purged)
    except Exception:
        logger.error("RECYCLE_BIN_AUTO_PURGE_SWEEP_CRASHED", exc_info=True)


@celery_app.task(
    name="retention.cleanup_expired_records",
    bind=True,
    acks_late=True,
    soft_time_limit=settings.retention_soft_time_limit,
    time_limit=settings.retention_hard_time_limit,
    autoretry_for=(OperationalError, InterfaceError),
    retry_backoff=30,
    retry_backoff_max=600,
    retry_jitter=True,
    max_retries=3,
)
def cleanup_expired_records(self) -> None:
    """Data retention: cleans calls older than their company's retention days (app/services/call_retention.py). Off unless
    RETENTION_ENABLED=true; counts only while RETENTION_DRY_RUN=true. Retries only temporary database failures: every batch already
    committed stays committed, and a repeated or concurrent run is safe (advisory lock, SKIP LOCKED, idempotent updates)."""
    from app.services import call_retention

    try:
        call_retention.run_scheduled()
    except SoftTimeLimitExceeded:
        logger.warning("RETENTION_SOFT_TIME_LIMIT task=%s the run was cut off, finished batches are saved", self.request.id)
