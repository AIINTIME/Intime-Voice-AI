import logging
import re
import uuid
from pathlib import Path

from app.config import settings
from app.services import s3_storage, tenant_folder

logger = logging.getLogger("storage")


def save_kb_document(document_id: uuid.UUID, filename: str, data: bytes, tenant_id: uuid.UUID | None = None) -> str:
    """Uploads to the shared S3 bucket when configured (under the company's own `tenant_<last 6>/files/`
    folder — see app/services/tenant_folder.py), returning the S3 object key as storage_url. Falls back to local disk only when S3 credentials
    aren't set (e.g. local dev without AWS creds) — not expected to trigger in any environment
    where S3 is actually configured.

    A tenant that chose its own AWS bucket (Settings > Database Setup) always uses it, and never the local disk
    fallback: its files must not end up anywhere it did not choose."""
    if s3_storage.kb_uses_tenant_storage(tenant_id) or s3_storage.is_configured():
        object_key = s3_storage.kb_document_object_key(document_id, filename, tenant_id)
        if tenant_id is not None:
            s3_storage.ensure_tenant_folders(tenant_id)
        s3_storage.upload_kb_document(object_key, data, tenant_id=tenant_id)
        return object_key

    kb_dir = Path(settings.storage_dir) / "kb"
    kb_dir.mkdir(parents=True, exist_ok=True)
    safe_name = filename.replace("/", "_").replace("\\", "_")
    path = kb_dir / f"{document_id}_{safe_name}"
    path.write_bytes(data)
    return str(path)


def save_ticket_attachment(
    ticket_id: uuid.UUID,
    attachment_id: uuid.UUID,
    safe_name: str,
    data: bytes,
    tenant_id: uuid.UUID | None = None,
    *,
    tree: tuple[str, str] | None = None,
) -> str:
    """Stores one support-ticket attachment (S3 when configured, else local disk) and returns its storage key.
    `safe_name` must already be sanitised (see services/support_tickets.safe_filename).
    `tree` = (category, file_name) selects the tenant-tree layout (`<tenant>/images|files/HH-0004_image1.jpeg`); it needs a tenant.
    Without it the older shapes are written, as before."""
    if tree is not None and tenant_id is None:
        raise ValueError("The tenant-tree layout needs a tenant")
    if s3_storage.is_configured():
        if tree is not None:
            category, file_name = tree
            try:
                s3_storage.ensure_ticket_folders(tenant_id)
            except Exception:  # markers are cosmetic (the upload below creates the prefix itself): never fail an upload over them
                logger.exception("TENANT_FOLDER_ENSURE_FAILED tenant=%s", tenant_id)
            key =s3_storage.ticket_attachment_tree_key(tenant_id, category, file_name)
        else:
            key = s3_storage.ticket_attachment_object_key(ticket_id, attachment_id, safe_name, tenant_id)
        s3_storage.upload_ticket_attachment(key, data)
        return key
    if tree is not None:
        category, file_name = tree
        tree_folder = Path(settings.storage_dir) / "tickets" / str(tenant_id) / category
        tree_folder.mkdir(parents=True, exist_ok=True)
        tree_path = tree_folder / file_name
        tree_path.write_bytes(data)
        return str(tree_path)
    folder = Path(settings.storage_dir) / "tickets" / str(ticket_id)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{attachment_id}_{safe_name}"
    path.write_bytes(data)
    return str(path)


_TENANT_ATTACHMENT_FOLDER = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}_attachments/")


def is_s3_ticket_key(storage_key: str) -> bool:
    """True for an S3 key: the older shared prefix, or the per-tenant `<tenant_id>_attachments/` folder."""
    return storage_key.startswith(f"{settings.s3_ticket_attachments_prefix}/") or bool(_TENANT_ATTACHMENT_FOLDER.match(storage_key))


def delete_ticket_attachment(storage_key: str) -> None:
    if not storage_key:
        return
    if is_s3_ticket_key(storage_key):
        s3_storage.delete_ticket_object(storage_key)
        return
    try:
        Path(storage_key).unlink(missing_ok=True)
    except OSError:
        logger.exception("TICKET_ATTACHMENT_LOCAL_DELETE_FAILED path=%s", storage_key)


def delete_kb_document(storage_url: str, tenant_id: uuid.UUID | None = None, strict: bool = False) -> None:
    """Best-effort cleanup of whatever save_kb_document above actually wrote — an S3 object if
    storage_url is one of this app's own KB-document keys (distinguished by its prefix, not by
    today's config state, so a document saved under one backend still deletes correctly even if
    the app's S3 configuration changes later), otherwise a local file. Matches the "log and
    continue, never fail the request" posture already used for this same document's Pinecone-side
    delete, right next to every call site of this function (app/routers/knowledge.py). `strict=True` raises instead of logging."""
    if not storage_url:
        return
    owner = tenant_folder.owner_folder_of_key(storage_url)
    if owner is not None:
        # A key in a company's folder is deleted only for that company: a row can never make us delete another company's file.
        if tenant_id is None or owner != tenant_folder.folder_name(tenant_id):
            logger.error("KB_DOCUMENT_DELETE_REFUSED key=%s tenant=%s", storage_url, tenant_id)
            if strict:
                raise PermissionError("This file is not in this company's folder.")
            return
        s3_storage.delete_kb_object(storage_url, tenant_id=tenant_id, strict=strict)
        return
    if storage_url.startswith(f"{settings.s3_kb_documents_prefix}/"):
        s3_storage.delete_kb_object(storage_url, tenant_id=tenant_id, strict=strict)
        return
    try:
        Path(storage_url).unlink(missing_ok=True)
    except OSError:
        logger.exception("KB_DOCUMENT_LOCAL_DELETE_FAILED path=%s", storage_url)
        if strict:
            raise
