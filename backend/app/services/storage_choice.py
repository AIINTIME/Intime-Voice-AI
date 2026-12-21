"""The company's storage choice: Hi & Hello Managed Services or its own AWS and Pinecone (Settings > Database Setup).

The choice is a flag on the `consents` table (app/models/user.py::Consent.storage_consent), the same pattern as the Retention values
(app/services/retention.py): NULL on every row until an Admin chooses, then written by UPDATE onto the newest agreement row of every Admin
of the company, and read as the company's newest non-NULL value. NULL means "not chosen yet": a Knowledge Base upload is refused until the
Admin chooses (app/routers/knowledge.py). Nothing here holds a secret. The company's own AWS and Pinecone keys are in
tenant_storage_settings.secrets_enc (app/services/tenant_storage.py), encrypted with the company's own key.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.models.tenant_storage import STORAGE_MODE_CUSTOM, STORAGE_MODE_MANAGED
from app.models.user import ROLE_ADMIN, Consent, User

logger = logging.getLogger("storage_choice")

CHOICES = (STORAGE_MODE_MANAGED, STORAGE_MODE_CUSTOM)


class StorageChoiceMissing(Exception):
    """The consents storage columns are not in the database yet (the migration has not been applied)."""


class StorageNoAgreementRecord(Exception):
    """No Admin of the company has a consent row to hold the choice. Cannot happen for an Admin who got past the agreement."""


@dataclass(frozen=True)
class Choice:
    value: str | None  # None = not chosen yet
    updated_at: datetime | None = None
    proof: dict | None = None


def get_choice(db: Session, tenant_id: uuid.UUID) -> Choice:
    """The company's current choice (the newest non-NULL value). Raises StorageChoiceMissing while the migration is not applied."""
    try:
        row = db.execute(
            select(Consent.storage_consent, Consent.storage_consent_updated_at, Consent.storage_consent_proof)
            .where(Consent.tenant_id == tenant_id, Consent.storage_consent_updated_at.is_not(None))
            .order_by(Consent.storage_consent_updated_at.desc(), Consent.created_at.desc())
            .limit(1)
        ).first()
    except (ProgrammingError, OperationalError) as exc:
        db.rollback()  # the failed statement aborted the transaction
        logger.warning("STORAGE_CHOICE_MISSING the consents storage columns are not in the database: run `alembic upgrade head`")
        raise StorageChoiceMissing() from exc
    if row is None or row[0] not in CHOICES:
        return Choice(None)
    return Choice(row[0], row[1], row[2])


def _admin_rows(db: Session, tenant_id: uuid.UUID) -> list[Consent]:
    """The newest consent row of every Admin of the company (the rows that hold the choice, as for Retention)."""
    admin_ids = db.scalars(select(User.id).where(User.tenant_id == tenant_id, User.role == ROLE_ADMIN)).all()
    rows: list[Consent] = []
    for admin_id in admin_ids:
        row = db.scalar(select(Consent).where(Consent.user_id == admin_id, Consent.tenant_id == tenant_id).order_by(Consent.created_at.desc()).limit(1))
        if row is not None:
            rows.append(row)
    return rows


def set_choice(db: Session, tenant_id: uuid.UUID, value: str, proof: dict, now: datetime | None = None) -> None:
    """Writes the choice and its proof onto every Admin's newest consent row. The caller commits (so the audit row and the settings
    change commit with it). The proof must never carry a secret."""
    if value not in CHOICES:
        raise ValueError(f"storage choice must be one of {CHOICES}: {value!r}")
    rows = _admin_rows(db, tenant_id)
    if not rows:
        raise StorageNoAgreementRecord()
    stamp = now or datetime.now(timezone.utc)
    for row in rows:
        row.storage_consent = value
        row.storage_consent_updated_at = stamp
        row.storage_consent_proof = proof
