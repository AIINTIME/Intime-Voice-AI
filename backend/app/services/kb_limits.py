"""The Knowledge Base permission and limits the platform gave a company (table `sa_kb_details`, written by the Super Admin application).

  * 'enabled' row: the company may create collections and upload documents. Every file may be at most `max_file_size_mb`, and the
    company's documents in total (all its collections together) at most `max_number_of_files`.
  * 'disabled' row, or no row: the company has no permission to set up a Knowledge Base. No new collection, no upload. What it already
    has stays: it can still be read and searched (agents on live calls keep working) and deleted.
  * The table is not in the database (an older database): nothing is enforced and everything works as before, with the global size cap.

What counts toward the total: documents of the company's collections that are not purged (the recycle bin counts, it can be restored)
and that did not fail. A failed upload leaves a row that holds no file the company can use, so it does not use up a place."""

import logging
import uuid
from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.models.kb_limits import KbDetails

logger = logging.getLogger("kb_limits")

DEFAULT_MAX_FILE_MB = 20
DEFAULT_MAX_FILES = 10

_TABLE_SEEN: set = set()
_TABLE_WARNED: set = set()


@dataclass(frozen=True)
class KbLimits:
    enforced: bool  # False only when the table is not in this database
    enabled: bool
    max_file_mb: int
    max_files: int | None  # None: no cap (not enforced)

    @property
    def max_file_bytes(self) -> int:
        return self.max_file_mb * 1024 * 1024


def _table_exists(db: Session) -> bool:
    bind = db.get_bind()
    if bind in _TABLE_SEEN:
        return True
    if inspect(db.connection()).has_table(KbDetails.__tablename__):
        _TABLE_SEEN.add(bind)
        return True
    if bind not in _TABLE_WARNED:  # once per database, not once per request
        _TABLE_WARNED.add(bind)
        logger.warning("KB_LIMITS_TABLE_MISSING sa_kb_details is not in the database: Knowledge Base limits are not enforced")
    return False


def get_limits(db: Session, tenant_id: uuid.UUID) -> KbLimits:
    if not _table_exists(db):
        return KbLimits(enforced=False, enabled=True, max_file_mb=settings.kb_max_upload_mb, max_files=None)
    row = db.scalar(select(KbDetails).where(KbDetails.tenant_id == tenant_id))
    if row is None:
        return KbLimits(enforced=True, enabled=False, max_file_mb=DEFAULT_MAX_FILE_MB, max_files=DEFAULT_MAX_FILES)
    return KbLimits(enforced=True, enabled=row.status == "enabled", max_file_mb=row.max_file_size_mb, max_files=row.max_number_of_files)


def count_files(db: Session, tenant_id: uuid.UUID) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(KnowledgeDocument)
            .join(KnowledgeBase, KnowledgeBase.id == KnowledgeDocument.collection_id)
            .where(
                KnowledgeDocument.tenant_id == tenant_id,
                KnowledgeBase.tenant_id == tenant_id,
                KnowledgeBase.purged_at.is_(None),
                KnowledgeDocument.status != "failed",
            )
        )
        or 0
    )


NOT_ENABLED = {
    "code": "kb_not_enabled",
    "message": "The Knowledge Base is not enabled for your organisation. Contact Hi & Hello to have it switched on.",
}


def require_enabled(db: Session, tenant_id: uuid.UUID) -> KbLimits:
    """The company's limits, or 409 `kb_not_enabled` when it has no permission to set up a Knowledge Base."""
    limits = get_limits(db, tenant_id)
    if not limits.enabled:
        raise HTTPException(status_code=409, detail=NOT_ENABLED)
    return limits


def file_limit_reached(limits: KbLimits) -> dict:
    return {
        "code": "kb_file_limit_reached",
        "message": (
            f"Your organisation can keep at most {limits.max_files} files in its Knowledge Base, across all collections. "
            "Delete a file, or ask Hi & Hello to raise the limit."
        ),
    }


def lock_company(db: Session, tenant_id: uuid.UUID) -> None:
    """Two uploads at the same moment must not both pass the count: one waits for the other's commit. PostgreSQL only (the lock lasts
    to the end of the transaction); the SQLite of the unit tests has one writer at a time anyway."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(select(func.pg_advisory_xact_lock(func.hashtext(f"kb-files:{tenant_id}"))))
