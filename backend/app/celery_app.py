"""Celery app: replaces the in-process asyncio loops that used to run inside the FastAPI process
(app/main.py's old lifespan) with periodic tasks on a separate worker, backed by Redis.

Run the worker with beat embedded (`-B`): this codebase's call/webhook/campaign volume is low enough
that a dedicated beat process is unnecessary overhead, the same reasoning app/services/scheduler.py
already used for "why asyncio polling, not a real queue" before this migration.

    celery -A app.celery_app worker -B --loglevel=info          # Linux (prod, Docker)

Windows allows neither `-B` (Celery refuses it outright: "-B option does not work on Windows") nor
the default prefork worker pool (needs os.fork(), which Windows has no equivalent of) — so local dev
on Windows runs worker and beat as two separate processes, and the worker needs a different pool:

    celery -A app.celery_app worker --pool=solo --loglevel=info   # Windows (dev), process 1
    celery -A app.celery_app beat --loglevel=info                 # Windows (dev), process 2

start-dev.sh (project root) runs both of these for you.

The actual task bodies live in app/tasks.py; this module only wires up the app, broker and schedule.
"""

import ssl

from celery import Celery

from app.config import settings

celery_app = Celery("voiceops", broker=settings.redis_url, include=["app.tasks"])

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    # Without this, a rediss:// broker (TLS — e.g. a managed Redis such as Upstash) connects with
    # certificate verification silently OFF by default (kombu's own behaviour, confirmed via its
    # logged warning): fine for redis:// (ignored, no TLS involved — e.g. a self-hosted Redis),
    # required for rediss:// to actually mean something.
    broker_use_ssl={"ssl_cert_reqs": ssl.CERT_REQUIRED},
    # Every task here is fire-and-forget (periodic side-effecting work, nothing awaits a return
    # value) — skip the result backend entirely rather than spend Redis keys/writes on results
    # nothing reads.
    task_ignore_result=True,
    broker_connection_retry_on_startup=True,
    # Only the data retention task has its own queue. Every other task stays on the default queue, so nothing existing is rerouted.
    # The worker listens to both (docker-compose.yml: -Q celery,maintenance).
    task_routes={"retention.cleanup_expired_records": {"queue": "maintenance"}},
    beat_schedule={
        # Matches app/services/scheduler.py's old POLL_INTERVAL_SECONDS.
        "place-due-scheduled-calls": {
            "task": "app.tasks.run_scheduler_tick",
            "schedule": 30.0,
        },
        # Matches app/services/campaign_runner.py's old campaign_tick_seconds setting.
        "tick-campaigns": {
            "task": "app.tasks.run_campaign_tick",
            "schedule": float(settings.campaign_tick_seconds),
        },
        # Matches app/services/integration_events.py's old POLL_INTERVAL_SECONDS.
        "dispatch-due-integration-deliveries": {
            "task": "app.tasks.dispatch_due_integration_deliveries",
            "schedule": 10.0,
        },
        # Matches app/services/integration_events.py's old PURGE_EVERY_SECONDS.
        "purge-old-integration-deliveries": {
            "task": "app.tasks.purge_old_integration_deliveries",
            "schedule": 3600.0,
        },
        # Every tenant gets its ticket attachment folders (images/, files/) in S3 without anyone doing it by hand.
        "ensure-tenant-attachment-folders": {
            "task": "app.tasks.ensure_tenant_attachment_folders",
            "schedule": 300.0,
        },
        # Catches a number Vobiz reclaimed on its own (non-renewal, non-payment, a carrier-side block) before a
        # human notices it stopped working. See app/services/phone_lapse.py.
        "check-vobiz-phone-lapses": {
            "task": "app.tasks.check_vobiz_phone_lapses",
            "schedule": 900.0,
        },
        # Data retention: cleans calls older than each company's retention days. Does nothing unless RETENTION_ENABLED=true, and only
        # counts while RETENTION_DRY_RUN=true (app/services/call_retention.py). A message not picked up within one interval expires, so
        # stale runs never pile up behind a busy worker.
        "retention-cleanup-expired-records": {
            "task": "retention.cleanup_expired_records",
            "schedule": float(max(1, settings.retention_interval_minutes) * 60),
            "options": {"queue": "maintenance", "expires": float(max(1, settings.retention_interval_minutes) * 60)},
        },
        # Recycle Bin auto-purge: does nothing unless KB_RECYCLE_BIN_AUTO_PURGE_DAYS > 0 (app/services/recycle_bin.py::sweep_expired_kb).
        "sweep-expired-kb-recycle-bin": {
            "task": "app.tasks.sweep_expired_kb_recycle_bin",
            "schedule": float(max(1, settings.kb_recycle_bin_auto_purge_interval_minutes) * 60),
            "options": {"queue": "maintenance", "expires": float(max(1, settings.kb_recycle_bin_auto_purge_interval_minutes) * 60)},
        },
    },
)
