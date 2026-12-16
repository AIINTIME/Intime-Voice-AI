"""The per-company folder inside an S3 bucket, inside the Knowledge Base folder `voiceai-kb-documents/` (setting `s3_kb_documents_prefix`):

    voiceai-kb-documents/tenant_<last 6 characters of the company id>/files/<document id>_<file name>
    voiceai-kb-documents/tenant_<last 6 characters of the company id>/images/        (kept ready for images; nothing writes there yet)

Call recordings do NOT go in the Knowledge Base folder. They have their own folder (setting `s3_recordings_prefix`), in the platform
bucket and in a company's own bucket alike:

    voiceai-recordings/tenant_<last 6 characters of the company id>/<call id>.mp3

Recordings saved before this layout are at `voiceai-kb-documents/tenant_<last 6>/<call id>.mp3`. Their key is stored on the call row and
read from there, so they keep playing and the retention job still deletes them; nothing is moved.

The same layout is used in the platform bucket and in a company's own. S3 has no real folders: they appear when the first file is saved
under the path, so nothing has to exist beforehand, not even `voiceai-kb-documents/` itself.

Two older shapes still delete (a key is read, never rewritten): the flat `voiceai-kb-documents/<document id>_<name>` of the first version,
and `tenant_<last 6>/files/...` at the top of the bucket, which commit c629af8 wrote for a short time.

Six characters of a random id are not guaranteed unique. In the shared platform bucket two companies with the same six would share
a folder, and the delete of one company's folder would delete the other's files. So before anything is written to the platform bucket
(and before any folder is swept) `assert_unique` checks that no other company has the same six, and a clash refuses the upload and is
logged. In a company's OWN bucket a clash is harmless (only that company writes there), so it is not checked."""

import logging
import re
import uuid

from sqlalchemy import String, cast, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.tenant import Tenant

logger = logging.getLogger("tenant_folder")

FILES = "files"
IMAGES = "images"
_FOLDER = re.compile(r"^tenant_[0-9a-f]{6}$")


def kb_root() -> str:
    """The Knowledge Base folder every company folder sits in (default `voiceai-kb-documents`), without a trailing slash."""
    return settings.s3_kb_documents_prefix.strip("/")


def recordings_root() -> str:
    """The call recordings folder every company's recordings folder sits in (default `voiceai-recordings`), without a trailing slash.
    Separate from the Knowledge Base folder: `voiceai-kb-documents/` holds knowledge base files only."""
    return settings.s3_recordings_prefix.strip("/")


def _key_pattern() -> re.Pattern:
    # The configured folder is optional, so a key from the earlier top-of-bucket layout is still recognised.
    return re.compile(rf"^(?:{re.escape(kb_root())}/)?(tenant_[0-9a-f]{{6}})/(files|images)/.+")


class TenantFolderClash(Exception):
    """Another company has the same last six characters of its id, so the shared folder name is not safe for this company."""


def folder_name(tenant_id: uuid.UUID) -> str:
    """`tenant_` plus the last six hex characters of the id, for example `tenant_9f3a1c`."""
    name = f"tenant_{tenant_id.hex[-6:]}"
    assert _FOLDER.match(name)
    return name


def kb_folder(tenant_id: uuid.UUID) -> str:
    """The company's folder with the Knowledge Base folder in front, no trailing slash: `voiceai-kb-documents/tenant_9f3a1c`."""
    return f"{kb_root()}/{folder_name(tenant_id)}"


def recordings_folder(tenant_id: uuid.UUID) -> str:
    """The company's call recordings folder, no trailing slash: `voiceai-recordings/tenant_9f3a1c`."""
    return f"{recordings_root()}/{folder_name(tenant_id)}"


def legacy_root_folder(tenant_id: uuid.UUID) -> str:
    """Where commit c629af8 put the company folder (top of the bucket). Only read and swept, never written."""
    return folder_name(tenant_id)


def owner_folder_of_key(key: str) -> str | None:
    """The `tenant_xxxxxx` folder a key sits in, or None when the key is not in the per-company layout (the flat old keys)."""
    match = _key_pattern().match(key or "")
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
