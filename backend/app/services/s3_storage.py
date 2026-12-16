"""S3 access for call recordings — LiveKit's own Egress uploads the recording file directly to
this bucket (app/services/livekit_dispatch.py::start_call_recording); this module only ever reads
it back. The bucket is kept private (no public read access) per the real security decision made
when scoping this feature (2026-09-30) — call audio is sensitive candidate/customer data.

Two different read paths, for two different trust boundaries: stream_recording() streams the
object straight through this app's own backend for the frontend (2026-11-24 — the browser never
gets any S3 URL, not even a short-lived presigned one, since that's still a direct line to the
bucket for however long it's valid). presigned_recording_url() still hands out a short-lived
presigned GET URL, but only to genuinely external consumers that can't carry this app's own
session auth — the public /api/v1 API and webhook deliveries (app/services/public_data.py,
app/services/integration_events.py) — not to this app's own frontend any more.
"""

import logging
import threading
import time
import uuid

import boto3

from app.config import settings
from app.services import tenant_folder, tenant_storage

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


def recording_destination(tenant_id: uuid.UUID | None):
    """Where this company's NEW recordings go: ("platform", None) on Managed Services or with no choice saved, ("custom", its own
    storage settings) on "Use Your Own Services". Raises tenant_storage.TenantStorageError when the company chose its own storage but the
    saved details cannot be read: the caller then records nothing, it never falls back to the platform bucket."""
    own = tenant_storage.get_custom_storage(tenant_id)
    return ("custom", own) if own is not None else ("platform", None)


def recording_object_key(call_id: str, tenant_id: uuid.UUID | None = None, own_bucket: bool = False) -> str:
    """The deterministic S3 key a given call's recording is (or will be) stored at — computed
    the same way at both write time (start_call_recording, before the call even starts) and read
    time (here), so nothing needs to track or look up a mapping between the two.

    With a company: `voiceai-recordings/tenant_<last 6 of its id>/<call id>.mp3`. On Managed Services (or with no storage choice yet) that is
    in the PLATFORM bucket; on "Use Your Own Services" the same path is used in the company's OWN bucket (the caller picks the bucket).
    `voiceai-kb-documents/` is for Knowledge Base files only and never holds a recording. In the platform bucket, when another company shares
    the same last six characters, or the check cannot be made, the folder carries the whole id instead:
    `voiceai-recordings/tenant_<32 hex characters of its id>/<call id>.mp3` (it cannot clash). Without a company (not expected from the
    app) the flat `voiceai-recordings/<call id>.mp3` of the first version.
    Calls recorded before this change keep their old key (some are under `voiceai-kb-documents/tenant_<last 6>/`): the key is stored on
    the call row and read from there, never rebuilt."""
    if tenant_id is None:
        return f"{tenant_folder.recordings_root()}/{call_id}.mp3"
    if own_bucket:  # the company's own bucket: only this company writes there, so a shared last six characters are harmless
        return f"{tenant_folder.recordings_folder(tenant_id)}/{call_id}.mp3"
    if _folder_clashes(tenant_id):
        return f"{tenant_folder.recordings_root()}/tenant_{tenant_id.hex}/{call_id}.mp3"
    return f"{tenant_folder.recordings_folder(tenant_id)}/{call_id}.mp3"


_CLASH_TTL_S = 300.0
_clash_cache: dict[uuid.UUID, tuple[float, bool]] = {}


def _folder_clashes(tenant_id: uuid.UUID) -> bool:
    """True when another company has the same last six characters of its id (so the shared folder name is not safe to write into).
    Read through its own short-lived session and remembered for five minutes, so a call start does not wait on a query every time.
    If the check itself fails the long folder (whole id) is used: a recording is never put in a folder that might belong to another company."""
    now = time.monotonic()
    hit = _clash_cache.get(tenant_id)
    if hit and now - hit[0] < _CLASH_TTL_S:
        return hit[1]
    try:
        from app.database import SessionLocal

        with SessionLocal() as db:
            clash = tenant_folder.clashes(db, tenant_id)
    except Exception:
        logger.exception("S3_RECORDING_CLASH_CHECK_FAILED tenant=%s", tenant_id)
        return True
    if clash:
        logger.error("S3_TENANT_FOLDER_CLASH tenant=%s folder=%s recording goes to the whole-id folder", tenant_id, tenant_folder.folder_name(tenant_id))
    _clash_cache[tenant_id] = (now, clash)
    return clash

def kb_document_object_key(document_id: uuid.UUID, filename: str, tenant_id: uuid.UUID | None = None) -> str:
    """The deterministic S3 key a given KB document is stored at — same "derive, don't track a
    mapping" approach as recording_object_key above. With a company: `voiceai-kb-documents/tenant_<last 6 of its id>/files/<document id>_<name>`,
    in the platform bucket and in a company's own bucket alike (app/services/tenant_folder.py). Without one (not expected from the app):
    the older flat `voiceai-kb-documents/<document id>_<name>`, which documents saved before this layout still use and which still deletes.
    Filename is sanitized the same way app/services/storage.py's local-disk fallback
    already did, so switching between the two backends never changes the key/path shape."""
    safe_name = filename.replace("/", "_").replace("\\", "_")
    if tenant_id is None:
        return f"{settings.s3_kb_documents_prefix}/{document_id}_{safe_name}"
    return f"{tenant_folder.kb_folder(tenant_id)}/{tenant_folder.FILES}/{document_id}_{safe_name}"


# (bucket, folder) pairs whose folder markers were already created by this process, so an upload does not repeat the two requests.
_folders_made: set[tuple[str, str]] = set()
_folders_lock = threading.Lock()


def ensure_tenant_folders(tenant_id: uuid.UUID) -> None:
    """Creates the company's `files/` and `images/` folders inside `voiceai-kb-documents/tenant_<last 6>/` (the empty "folder" objects the S3
    console shows) when they are not there. Nothing has to exist before: S3 makes `voiceai-kb-documents/` and the company folder appear with
    the first object. Best effort: a failure is logged and the upload goes on, because the folders are only for tidiness; the key alone
    makes the layout."""
    folder = tenant_folder.kb_folder(tenant_id)
    try:
        client, bucket = _kb_client_and_bucket(tenant_id)
        with _folders_lock:
            if (bucket, folder) in _folders_made:
                return
        for name in (tenant_folder.FILES, tenant_folder.IMAGES):
            key = f"{folder}/{name}/"
            try:
                client.head_object(Bucket=bucket, Key=key)
            except Exception:
                client.put_object(Bucket=bucket, Key=key, Body=b"")
        with _folders_lock:
            _folders_made.add((bucket, folder))
    except Exception:
        logger.exception("S3_TENANT_FOLDERS_FAILED folder=%s", folder)


def ensure_recording_folders(object_key: str, own_storage=None) -> None:
    """Creates the folders a recording key sits in (`voiceai-recordings/` and `voiceai-recordings/tenant_<last 6>/`) as the empty "folder"
    objects the S3 console shows, when they are not there yet. Works for the platform bucket and, with `own_storage` (a
    tenant_storage.CustomStorage), for the company's own bucket. S3 would also make the folders appear with the first recording, so this
    only keeps the console tidy and shows at once where recordings go. Best effort: a failure is logged and the recording still starts."""
    parts = object_key.split("/")[:-1]  # the key without its file name
    if not parts:
        return
    try:
        if own_storage is not None:
            client, bucket = tenant_storage._s3_client(own_storage), own_storage.s3_bucket
        else:
            client, bucket = _client(), settings.s3_bucket
        for depth in range(1, len(parts) + 1):
            folder = "/".join(parts[:depth])
            with _folders_lock:
                if (bucket, folder) in _folders_made:
                    continue
            marker = f"{folder}/"
            try:
                client.head_object(Bucket=bucket, Key=marker)
            except Exception:
                client.put_object(Bucket=bucket, Key=marker, Body=b"")
            with _folders_lock:
                _folders_made.add((bucket, folder))
    except Exception:
        logger.exception("S3_RECORDING_FOLDERS_FAILED key_folder=%s", "/".join(parts))


def delete_tenant_folder(tenant_id: uuid.UUID) -> int:
    """PLATFORM bucket only. Deletes everything under `voiceai-kb-documents/tenant_<last 6>/files/` and `/images/`: documents, orphans whose
    database row is gone, the folder markers. Call recordings in the company folder itself are kept. Also sweeps `tenant_<last 6>/` at the top of the bucket, where commit c629af8 wrote files for a short time.
    Raises on any failure (the move to the company's own accounts must say so). The caller has checked that no other company shares the
    folder name (tenant_folder.assert_unique). Returns how many objects were deleted."""
    client, bucket = _client(), settings.s3_bucket
    deleted = 0
    # Only the Knowledge Base subfolders. Call recordings live in `voiceai-recordings/` (calls saved earlier: `tenant_<last 6>/<call id>.mp3`) and are NOT swept: the calls
    # stay, so their audio stays.
    kb = tenant_folder.kb_folder(tenant_id)
    legacy = tenant_folder.legacy_root_folder(tenant_id)
    for folder in (f"{kb}/{tenant_folder.FILES}", f"{kb}/{tenant_folder.IMAGES}", legacy):
        prefix = f"{folder}/"
        for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
            keys = [{"Key": item["Key"]} for item in page.get("Contents", [])]
            if not keys:
                continue
            result = client.delete_objects(Bucket=bucket, Delete={"Objects": keys, "Quiet": True})
            if result.get("Errors"):
                raise RuntimeError(f"S3 could not delete {len(result['Errors'])} object(s) under {prefix}")
            deleted += len(keys)
        with _folders_lock:
            _folders_made.discard((bucket, folder))
    return deleted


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


def delete_kb_object(object_key: str, *, tenant_id: uuid.UUID | None = None, strict: bool = False) -> None:
    """Best-effort — matches the "log and continue, never fail the request" posture already used
    for this same document's Pinecone-side delete, right next to every call site of this
    function (app/routers/knowledge.py). `strict=True` re-raises instead: the switch to the company's own storage
    must be able to say a file could not be removed (DPDP: no footprint left behind)."""
    try:
        client, bucket = _kb_client_and_bucket(tenant_id)
        client.delete_object(Bucket=bucket, Key=object_key)
    except Exception:
        logger.exception("S3_KB_DOCUMENT_DELETE_FAILED key=%s", object_key)
        if strict:
            raise


def put_kb_bytes(object_key: str, data: bytes, *, tenant_id: uuid.UUID | None = None, content_type: str = "application/octet-stream") -> None:
    """Writes a small object into the company's Knowledge Base bucket (its own bucket when it chose its own storage). Raises on failure."""
    client, bucket = _kb_client_and_bucket(tenant_id)
    client.put_object(Bucket=bucket, Key=object_key, Body=data, ContentType=content_type)


def get_kb_bytes(object_key: str, *, tenant_id: uuid.UUID | None = None) -> bytes | None:
    """Reads one object of the company's Knowledge Base bucket. None when it is not there. Raises on any other failure."""
    client, bucket = _kb_client_and_bucket(tenant_id)
    try:
        return client.get_object(Bucket=bucket, Key=object_key)["Body"].read()
    except Exception as exc:  # noqa: BLE001
        if _is_missing(exc):
            return None
        raise


def list_kb_objects(prefix: str, *, tenant_id: uuid.UUID | None = None) -> list[tuple[str, int]]:
    """(key, size in bytes) of every object under `prefix` in the company's Knowledge Base bucket. Read only. Raises on failure."""
    client, bucket = _kb_client_and_bucket(tenant_id)
    found: list[tuple[str, int]] = []
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        found.extend((item["Key"], int(item.get("Size", 0))) for item in page.get("Contents", []))
    return found


def ticket_attachment_object_key(ticket_id: uuid.UUID, attachment_id: uuid.UUID, safe_name: str, tenant_id: uuid.UUID | None = None) -> str:
    """With a tenant: `<tenant_id>_attachments/<ticket_id>/<attachment_id>_<name>`. The Super Admin app links a file only when
    the key starts with that folder (docs/support-tickets-contract.md rule 4). Without one: the older shared prefix."""
    folder = f"{tenant_id}_attachments" if tenant_id else settings.s3_ticket_attachments_prefix
    return f"{folder}/{ticket_id}/{attachment_id}_{safe_name}"


def ticket_attachment_tree_key(tenant_id: uuid.UUID, category: str, file_name: str) -> str:
    """`<prefix>/<tenant_id>/images|files/HH-0004_image1.jpeg`. `file_name` is built by support_tickets.tree_file_name, so the key
    holds no user text. The Super Admin app accepts only this shape (and checks the tenant in it against the row's tenant)."""
    if category not in ("images", "files"):
        raise ValueError(f"Unknown attachment category '{category}'")
    return f"{settings.s3_ticket_attachments_prefix}/{tenant_id}/{category}/{file_name}"


def tenant_folder_markers(tenant_id: uuid.UUID) -> list[str]:
    """The two empty 'folder' objects that make a tenant's folders visible in the S3 console. S3 has no real folders:
    uploads work without them, they only exist so the structure is there before the tenant's first ticket."""
    base = f"{settings.s3_ticket_attachments_prefix}/{tenant_id}"
    return [f"{base}/images/", f"{base}/files/"]


def _is_missing(error) -> bool:
    code = str(getattr(error, "response", {}).get("Error", {}).get("Code", ""))
    return code in ("404", "NoSuchKey", "NotFound")


def ensure_ticket_folders(tenant_id: uuid.UUID, client=None) -> int:
    """Creates whichever of the tenant's two folder markers is missing. Safe to repeat. Returns how many it created.
    Returns 0 when S3 is not configured. Raises on a real S3 error: callers decide whether that matters."""
    if not is_configured():
        return 0
    from botocore.exceptions import ClientError

    client = client or _client()
    created = 0
    for key in tenant_folder_markers(tenant_id):
        try:
            client.head_object(Bucket=settings.s3_bucket, Key=key)
            continue
        except ClientError as e:
            if not _is_missing(e):
                raise
        client.put_object(Bucket=settings.s3_bucket, Key=key, Body=b"")
        created += 1
    return created


def list_tenant_folder_ids(client=None) -> set[str]:
    """Names of the tenant folders that already exist under the ticket attachments prefix (one paginated list call)."""
    client = client or _client()
    prefix = f"{settings.s3_ticket_attachments_prefix}/"
    found: set[str] = set()
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=settings.s3_bucket, Prefix=prefix, Delimiter="/"):
        for cp in page.get("CommonPrefixes", []):
            found.add(cp["Prefix"][len(prefix):].rstrip("/"))
    return found


def upload_ticket_attachment(object_key: str, data: bytes) -> None:
    """Raises on failure — the ticket upload route turns that into an error for the user."""
    _client().put_object(Bucket=settings.s3_bucket, Key=object_key, Body=data)


def delete_ticket_object(object_key: str) -> None:
    try:
        _client().delete_object(Bucket=settings.s3_bucket, Key=object_key)
    except Exception:
        logger.exception("S3_TICKET_ATTACHMENT_DELETE_FAILED key=%s", object_key)


def _recording_client_and_bucket(storage: str, tenant_id: uuid.UUID | None):
    """(client, bucket) for the bucket that holds a call's recording, or None when it cannot be used (platform S3 not configured, or the
    company's own storage is gone or unreadable). A "custom" recording is NEVER read from the platform bucket."""
    if storage == "custom":
        own = tenant_storage.get_custom_storage(tenant_id)
        if own is None:
            return None
        return tenant_storage._s3_client(own), own.s3_bucket
    if not is_configured():
        return None
    return _client(), settings.s3_bucket


def presigned_recording_url(
    object_key: str, *, download_filename: str | None = None, storage: str = "platform", tenant_id: uuid.UUID | None = None
) -> str | None:
    """For genuinely external consumers only (the public /api/v1 API, webhook deliveries) — this
    app's own frontend uses stream_recording() instead (see this module's own docstring). Returns
    None (not a raised exception) on any failure — a missing/misconfigured bucket, or an object
    that doesn't exist yet (e.g. Egress hasn't finished uploading), must not break the caller.
    Logged, not raised.

    download_filename, when given, asks S3 to echo back a Content-Disposition: attachment header
    naming this file, for a consumer that saves it directly rather than just streaming/playing it."""
    try:
        target = _recording_client_and_bucket(storage, tenant_id)
        if target is None:
            return None
        client, bucket = target
        params: dict[str, str] = {"Bucket": bucket, "Key": object_key}
        if download_filename:
            params["ResponseContentDisposition"] = f'attachment; filename="{download_filename}"'
        return client.generate_presigned_url("get_object", Params=params, ExpiresIn=_PRESIGNED_URL_EXPIRY_SECONDS)
    except Exception:
        logger.exception("S3_PRESIGN_FAILED key=%s", object_key)
        return None


def stream_recording(object_key: str, storage: str = "platform", tenant_id: uuid.UUID | None = None):
    """Streams a call recording straight from S3 through this backend, instead of ever handing the
    browser an S3 URL — even a short-lived presigned one (presigned_recording_url above). Real
    security decision (2026-11-24): the browser never gets a direct line to the bucket, at the cost
    of recording bandwidth now flowing through this server instead of S3 serving it directly.

    Returns None (not a raised exception) on any failure — same convention as
    presigned_recording_url: a missing object or a misconfigured bucket must not crash the caller,
    which turns None into a 404.

    Returns (body, content_length, content_type): `body` is boto3's StreamingBody, a real
    streaming iterator (`.iter_chunks()`) — never the whole file read into memory first."""
    try:
        target = _recording_client_and_bucket(storage, tenant_id)
        if target is None:
            return None
        client, bucket = target
        obj = client.get_object(Bucket=bucket, Key=object_key)
        return obj["Body"], obj.get("ContentLength"), obj.get("ContentType") or "audio/mpeg"
    except Exception:
        logger.exception("S3_RECORDING_STREAM_FAILED key=%s", object_key)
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


# --- Generic object helpers on the platform bucket (used by the H12 audio cache, app/tts/adapters.py) ---------------------
def put_object_bytes(object_key: str, data: bytes, *, content_type: str = "application/octet-stream") -> None:
    """Raises on failure: the audio cache must know a clip was not stored before it records a map entry."""
    _client().put_object(Bucket=settings.s3_bucket, Key=object_key, Body=data, ContentType=content_type)


def get_object_bytes(object_key: str) -> bytes | None:
    """None only when the object does not exist. Any other error raises, so a network blip is not read as a deleted file."""
    from botocore.exceptions import ClientError

    try:
        return _client().get_object(Bucket=settings.s3_bucket, Key=object_key)["Body"].read()
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") in ("NoSuchKey", "404", "NotFound"):
            return None
        raise


def delete_object_key(object_key: str) -> None:
    _client().delete_object(Bucket=settings.s3_bucket, Key=object_key)


def delete_prefix(prefix: str) -> int:
    """Delete every object under `prefix` (batches of 1000). Returns how many were removed."""
    client = _client()
    removed = 0
    token = None
    while True:
        kwargs = {"Bucket": settings.s3_bucket, "Prefix": prefix}
        if token:
            kwargs["ContinuationToken"] = token
        page = client.list_objects_v2(**kwargs)
        keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
        if keys:
            client.delete_objects(Bucket=settings.s3_bucket, Delete={"Objects": keys, "Quiet": True})
            removed += len(keys)
        if not page.get("IsTruncated"):
            return removed
        token = page.get("NextContinuationToken")


def delete_platform_recordings(keys: list[str], client=None) -> tuple[set[str], dict[str, str]]:
    """Deletes call recordings from OUR bucket with as few requests as possible (S3 takes up to 1000 keys in one delete_objects call).
    Used by the data retention job (app/services/call_retention.py). Never raises.

    Returns (done, failed): `done` holds every key S3 confirmed deleted. S3 also confirms a key that was already gone, and that counts
    as done. `failed` maps a key to the reason (an S3 error code, or a short text when the whole request failed). A key in `failed` is
    still in the bucket as far as we know: the caller keeps its pointer and tries again at the next run. When the platform bucket is
    not configured, every key fails: nothing is deleted on a guess."""
    unique = list(dict.fromkeys(k for k in keys if k))
    if not unique:
        return set(), {}
    if client is None:
        if not is_configured():
            return set(), {k: "platform_s3_not_configured" for k in unique}
        client = _client()
    done: set[str] = set()
    failed: dict[str, str] = {}
    for start in range(0, len(unique), 1000):
        chunk = unique[start : start + 1000]
        try:
            response = client.delete_objects(Bucket=settings.s3_bucket, Delete={"Objects": [{"Key": k} for k in chunk], "Quiet": False})
        except Exception as exc:
            logger.error("S3_RECORDING_BATCH_DELETE_FAILED keys=%d error=%s", len(chunk), type(exc).__name__)
            failed.update({k: type(exc).__name__ for k in chunk})
            continue
        errors = {e.get("Key"): str(e.get("Code") or "error") for e in response.get("Errors") or []}
        for key in chunk:
            if key in errors:
                failed[key] = errors[key]
            else:
                done.add(key)
    return done, failed
