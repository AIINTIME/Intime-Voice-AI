import uuid
from pathlib import Path

from app.config import settings


def save_kb_document(document_id: uuid.UUID, filename: str, data: bytes) -> str:
    """Local-disk storage for Phase 1 (no S3 credentials yet). Returns a storage_url string —
    swap this function's implementation for an S3 upload later without touching callers."""
    kb_dir = Path(settings.storage_dir) / "kb"
    kb_dir.mkdir(parents=True, exist_ok=True)

    safe_name = filename.replace("/", "_").replace("\\", "_")
    path = kb_dir / f"{document_id}_{safe_name}"
    path.write_bytes(data)
    return str(path)
