"""S3 access for call recordings — LiveKit's own Egress uploads the recording file directly to
this bucket (app/services/livekit_dispatch.py::start_call_recording); this module only ever reads
it back, by generating short-lived presigned GET URLs for playback in the frontend. The bucket is
kept private (no public read access) per the real security decision made when scoping this
feature (2026-09-30) — call audio is sensitive candidate/customer data — so a presigned URL,
generated fresh on each request rather than stored, is the only way the browser can play it back.
"""

import logging
import uuid

import boto3

from app.config import settings
from app.services import tenant_storage

logger = logging.getLogger("s3_storage")

_PRESIGNED_URL_EXPIRY_SECONDS = 3600


def _client():
    return boto3.client(
        "s3",
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
    )


def is_configured() -> bool:
    return bool(settings.s3_bucket and settings.s3_region and settings.s3_access_key_id and settings.s3_secret_access_key)


def recording_object_key(call_id: str) -> str:
    """The deterministic S3 key a given call's recording is (or will be) stored at — computed
    the same way at both write time (start_call_recording, before the call even starts) and read
    time (here), so nothing needs to track or look up a mapping between the two."""
    return f"{settings.s3_recordings_prefix}/{call_id}.mp3"

def kb_document_object_key(document_id: uuid.UUID, filename: str) -> str:
    """The deterministic S3 key a given KB document is stored at — same "derive, don't track a
    mapping" approach as recording_object_key above, isolated under its own prefix within the
    shared bucket (see s3_recordings_prefix's own comment for why this bucket has more than one
    tenant). Filename is sanitized the same way app/services/storage.py's local-disk fallback
    already did, so switching between the two backends never changes the key/path shape."""
    safe_name = filename.replace("/", "_").replace("\\", "_")
    return f"{settings.s3_kb_documents_prefix}/{document_id}_{safe_name}"


def kb_uses_tenant_storage(tenant_id: uuid.UUID | None) -> bool:
    """True when this tenant chose its own AWS bucket (Settings > Database Setup). Knowledge Base files only: recordings,
    ticket attachments and the greeting cache always stay on the platform bucket."""
    return tenant_storage.get_custom_storage(tenant_id) is not None


def _kb_client_and_bucket(tenant_id: uuid.UUID | None):
    custom = tenant_storage.get_custom_storage(tenant_id)
    if custom is not None:
        return tenant_storage._s3_client(custom), custom.s3_bucket
    return _client(), settings.s3_bucket


def upload_kb_document(object_key: str, data: bytes, *, tenant_id: uuid.UUID | None = None) -> None:
    """Raises on failure (unlike the recording/presign helpers below) — a KB upload's caller
    (app/routers/knowledge.py::upload_document) already wraps extraction/chunking/embedding in its
    own try/except that marks the document "failed" and re-raises, so letting this propagate
    reuses that same real error handling instead of silently pretending the upload succeeded.

    With a tenant that chose its own storage, the file goes to the tenant's bucket, never ours."""
    client, bucket = _kb_client_and_bucket(tenant_id)
    client.put_object(Bucket=bucket, Key=object_key, Body=data)


def delete_kb_object(object_key: str, *, tenant_id: uuid.UUID | None = None) -> None:
    """Best-effort — matches the "log and continue, never fail the request" posture already used
    for this same document's Pinecone-side delete, right next to every call site of this
    function (app/routers/knowledge.py)."""
    try:
        client, bucket = _kb_client_and_bucket(tenant_id)
        client.delete_object(Bucket=bucket, Key=object_key)
    except Exception:
        logger.exception("S3_KB_DOCUMENT_DELETE_FAILED key=%s", object_key)


def ticket_attachment_object_key(ticket_id: uuid.UUID, attachment_id: uuid.UUID, safe_name: str) -> str:
    return f"{settings.s3_ticket_attachments_prefix}/{ticket_id}/{attachment_id}_{safe_name}"


def upload_ticket_attachment(object_key: str, data: bytes) -> None:
    """Raises on failure — the ticket upload route turns that into an error for the user."""
    _client().put_object(Bucket=settings.s3_bucket, Key=object_key, Body=data)


def delete_ticket_object(object_key: str) -> None:
    try:
        _client().delete_object(Bucket=settings.s3_bucket, Key=object_key)
    except Exception:
        logger.exception("S3_TICKET_ATTACHMENT_DELETE_FAILED key=%s", object_key)


def presigned_recording_url(object_key: str, *, download_filename: str | None = None) -> str | None:
    """Returns None (not a raised exception) on any failure — a missing/misconfigured bucket, or
    an object that doesn't exist yet (e.g. Egress hasn't finished uploading), must not break
    loading the rest of a call's details. Logged, not raised.

    download_filename, when given, asks S3 to echo back a Content-Disposition: attachment header
    naming this file — what makes the frontend's Download button actually save a file with a real
    name instead of just opening/streaming the audio inline. Safe to set on the same URL used for
    in-page playback too: the waveform player (wavesurfer.js, via a native <audio> element) and any
    other resource-level fetch of this URL ignore Content-Disposition entirely — only a direct
    top-level navigation (clicking a link) honors it, which is exactly the one case this is for."""
    if not is_configured():
        return None
    try:
        params: dict[str, str] = {"Bucket": settings.s3_bucket, "Key": object_key}
        if download_filename:
            params["ResponseContentDisposition"] = f'attachment; filename="{download_filename}"'
        return _client().generate_presigned_url("get_object", Params=params, ExpiresIn=_PRESIGNED_URL_EXPIRY_SECONDS)
    except Exception:
        logger.exception("S3_PRESIGN_FAILED key=%s", object_key)
        return None


def greeting_cache_object_key(cache_key: str) -> str:
    """Where a pre-synthesized greeting (WAV) lives — content-addressed by sha256 of text + voice +
    pinned model + language (app/livekit/greeting_audio.py), so editing the greeting or changing
    the voice yields a different key and a stale file is simply never read again."""
    return f"{settings.s3_greeting_cache_prefix}/{cache_key}.wav"


def get_greeting_audio(object_key: str) -> bytes | None:
    """Best-effort read: None when missing or on any error (the caller then synthesizes live)."""
    try:
        return _client().get_object(Bucket=settings.s3_bucket, Key=object_key)["Body"].read()
    except Exception:
        return None


def put_greeting_audio(object_key: str, data: bytes) -> None:
    """Best-effort write — a failed cache upload must never affect the call."""
    try:
        _client().put_object(Bucket=settings.s3_bucket, Key=object_key, Body=data, ContentType="audio/wav")
    except Exception:
        logger.exception("S3_GREETING_CACHE_PUT_FAILED key=%s", object_key)
