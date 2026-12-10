"""Celery task bodies. Each one is a thin wrapper around a tick/claim function that already existed
in app/services/* for the old asyncio loops (app/main.py used to run these as asyncio.create_task
background loops; see app/celery_app.py's docstring for why they moved here) — the underlying logic
is unchanged, only what drives it.
"""

import asyncio
import logging
import uuid

from app.celery_app import celery_app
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
