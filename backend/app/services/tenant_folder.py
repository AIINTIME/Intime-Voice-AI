"""The per-company folder inside an S3 bucket: `tenant_<last 6 characters of the company id>/`, with `files/` (Knowledge Base documents)
and `images/` (kept ready for images; nothing writes there yet). The same layout is used in the platform bucket and in a company's own.

Six characters of a random id are not guaranteed unique. In the shared platform bucket two companies with the same six would share
a folder, and the delete of one company's folder would delete the other's files. So before anything is written to the platform bucket
(and before any folder is swept) `assert_unique` checks that no other company has the same six, and a clash refuses the upload and is
logged. In a company's OWN bucket a clash is harmless (only that company writes there), so it is not checked."""

import logging
import re
import uuid

from sqlalchemy import String, cast, func, select
from sqlalchemy.orm import Session

from app.models.tenant import Tenant

logger = logging.getLogger("tenant_folder")

FILES = "files"
IMAGES = "images"
_FOLDER = re.compile(r"^tenant_[0-9a-f]{6}$")
KEY = re.compile(r"^(tenant_[0-9a-f]{6})/(files|images)/.+")


class TenantFolderClash(Exception):
    """Another company has the same last six characters of its id, so the shared folder name is not safe for this company."""


def folder_name(tenant_id: uuid.UUID) -> str:
    """`tenant_` plus the last six hex characters of the id, for example `tenant_9f3a1c`."""
    name = f"tenant_{tenant_id.hex[-6:]}"
    assert _FOLDER.match(name)
    return name


def owner_folder_of_key(key: str) -> str | None:
    """The `tenant_xxxxxx` folder a key sits in, or None when the key is not in the per-company layout."""
    match = KEY.match(key or "")
    return match.group(1) if match else None


def clashes(db: Session, tenant_id: uuid.UUID) -> bool:
    """True when ANOTHER company's id ends with the same six characters."""
    suffix = tenant_id.hex[-6:]
    # Compared on the id without hyphens, so it reads the same on Postgres (uuid) and SQLite (hex text) and matches `tenant_id.hex`.
    plain = func.replace(func.lower(cast(Tenant.id, String)), "-", "")
    other = db.scalar(select(func.count()).select_from(Tenant).where(plain.like(f"%{suffix}"), Tenant.id != tenant_id))
    return bool(other)


def assert_unique(db: Session, tenant_id: uuid.UUID) -> None:
    if clashes(db, tenant_id):
        logger.error("S3_TENANT_FOLDER_CLASH tenant=%s folder=%s", tenant_id, folder_name(tenant_id))
        raise TenantFolderClash(folder_name(tenant_id))
