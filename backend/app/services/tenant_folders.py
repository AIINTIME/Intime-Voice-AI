"""Keeps every tenant's ticket attachment folders in S3 in place, with no manual step.

`<prefix>/<tenant_id>/images/` and `<prefix>/<tenant_id>/files/` are empty marker objects (S3 has no real folders). Three things
create them, all through s3_storage.ensure_tenant_folders, which is safe to repeat:
  1. the upload route, lazily, before the first file is written;
  2. company sign-up (app/routers/auth.py), right after the tenant is committed;
  3. this reconciler, run by Celery Beat, which also catches tenants created by another application (the Super Admin) and
     fills in the folders of tenants that existed before this feature.
A missing marker never blocks an upload: the upload itself creates the prefix.
"""

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.tenant import Tenant
from app.services import s3_storage

logger = logging.getLogger("tenant_folders")


def ensure_for_tenant(tenant_id: uuid.UUID) -> int:
    """Best-effort wrapper for callers that must never fail because of S3 (sign-up). Returns how many markers it created."""
    try:
        return s3_storage.ensure_tenant_folders(tenant_id)
    except Exception:
        logger.exception("TENANT_FOLDER_ENSURE_FAILED tenant=%s", tenant_id)
        return 0


def reconcile(db: Session, client=None) -> dict:
    """Creates the folders of every tenant that has none. One S3 list call finds the tenants that already have a folder; only
    the others are touched. Returns counts for the log."""
    if not s3_storage.is_configured():
        return {"skipped": "s3_not_configured"}
    tenant_ids = db.scalars(select(Tenant.id)).all()
    present = s3_storage.list_tenant_folder_ids(client)
    created = failed = 0
    for tenant_id in tenant_ids:
        if str(tenant_id) in present:
            continue
        try:
            created += s3_storage.ensure_tenant_folders(tenant_id, client)
        except Exception:
            failed += 1
            logger.exception("TENANT_FOLDER_RECONCILE_FAILED tenant=%s", tenant_id)
    result = {"tenants": len(tenant_ids), "already_present": len(present & {str(t) for t in tenant_ids}), "markers_created": created, "failed": failed}
    logger.info("TENANT_FOLDER_RECONCILE %s", result)
    return result
