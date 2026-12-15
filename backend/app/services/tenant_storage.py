"""Per-tenant storage: where a tenant's Knowledge Base files (AWS S3) and search data (Pinecone) live.

Two choices (Settings > Database Setup), held on the `consents` table (app/services/storage_choice.py):
  * NULL: the company has not chosen yet. A Knowledge Base upload is refused until it does (app/routers/knowledge.py). Existing
    data is still searched in the platform storage.
  * "managed": the platform's own bucket and index (settings in app/config.py).
  * "custom": the tenant's own AWS bucket and Pinecone index, saved by an Admin in tenant_storage_settings.

Rules this module enforces:
  * There is no server switch. The company's own choice is the switch.
  * A tenant in custom mode NEVER falls back to the platform storage. If its settings cannot be read, callers get
    TenantStorageError and the upload or search fails loudly. Silently filing a customer's files in our bucket would
    break the promise the customer chose.
  * Only the Knowledge Base uses this. Call recordings, ticket attachments and the greeting cache stay on the platform
    bucket (app/services/s3_storage.py).
  * The company's own AWS and Pinecone keys are encrypted with that company's own key, derived from PII_ENCRYPTION_MASTER_KEY
    (app/services/pii_crypto.py), never logged and never returned. Error messages carry codes, not values.
"""

import json
import logging
import re
import threading
import time
import uuid
from dataclasses import dataclass

from sqlalchemy import select

from app.config import settings
from app.database import SessionLocal
from app.models.tenant_storage import STORAGE_MODE_CUSTOM, TenantStorageSettings
from app.services import pii_crypto, storage_choice

logger = logging.getLogger("tenant_storage")

# The exact words an Admin agrees to for managed storage. Stored with every consent row. Change the text, bump the version.
CONSENT_VERSION = "2026-11-25"
CONSENT_WORDING = (
    "Hi & Hello will host our file storage and vector search on platform-managed infrastructure. "
    "Our files and the vector data derived from them are stored and processed on infrastructure managed by Hi & Hello. "
    "We do not need to provide AWS or Pinecone credentials. "
    "We have the authority to share this data on behalf of our organization. "
    "We can switch to our own AWS and Pinecone accounts later."
)

SECRET_FIELDS = ("aws_access_key_id", "aws_secret_access_key", "pinecone_api_key")

_REGION_RE = re.compile(r"^[a-z]{2}(-[a-z]+)+-\d$")  # us-east-1, ap-south-1, us-gov-west-1
_BUCKET_RE = re.compile(r"^[a-z0-9][a-z0-9.\-]{1,61}[a-z0-9]$")
_INDEX_RE = re.compile(r"^[a-z0-9][a-z0-9\-]{0,44}$")
_NAMESPACE_RE = re.compile(r"^[A-Za-z0-9_.\-]{1,64}$")
_PINECONE_HOST_SUFFIX = ".pinecone.io"


class TenantStorageError(Exception):
    """The tenant's own storage settings cannot be used. The message is safe to show to the user."""


class InvalidStorageConfig(ValueError):
    """A submitted value is not acceptable. The message is safe to show to the user."""


@dataclass(frozen=True)
class CustomStorage:
    aws_region: str
    s3_bucket: str
    aws_access_key_id: str
    aws_secret_access_key: str
    pinecone_api_key: str
    pinecone_host: str
    pinecone_index_name: str
    pinecone_namespace: str | None = None

    def location(self) -> tuple:
        """Where the data goes, without the secrets. Two settings with the same location store data in the same places."""
        return ("custom", self.aws_region, self.s3_bucket, self.pinecone_host, self.pinecone_index_name, self.pinecone_namespace or "")


PLATFORM_LOCATION = ("platform",)


@dataclass(frozen=True)
class CheckResult:
    ok: bool
    message: str
    # Set by check_pinecone when the index was recognised: "legacy" (classic integrated index) or "documents".
    backend: str | None = None


# ---------- the company's own secrets (encrypted at rest) ----------

def encrypt_secrets(tenant_id: uuid.UUID, secrets: dict) -> str:
    """The three secret values as one token, encrypted with this company's own key. Raises TenantStorageError."""
    try:
        return pii_crypto.encrypt(tenant_id, json.dumps({name: secrets[name] for name in SECRET_FIELDS}))
    except pii_crypto.PiiCryptoError as exc:
        logger.error("TENANT_STORAGE_ENCRYPT_FAILED tenant=%s", tenant_id)  # no value, no key
        raise TenantStorageError("The server cannot encrypt your storage details right now. Contact Hi & Hello support.") from exc


def decrypt_secrets(tenant_id: uuid.UUID, token: str | None) -> dict:
    """The saved secrets as a dict ({} when none are saved). Raises TenantStorageError when they cannot be read."""
    if not token:
        return {}
    try:
        return json.loads(pii_crypto.decrypt(tenant_id, token))
    except (pii_crypto.PiiCryptoError, ValueError) as exc:
        raise TenantStorageError(
            "This organisation's own storage settings cannot be read. An Admin must open Settings > Database Setup and save them again."
        ) from exc


# ---------- validation ----------

def normalise_pinecone_host(raw: str) -> str:
    """Accepts `abc.svc.xyz.pinecone.io`, with or without https:// and a trailing slash. Only Pinecone's own domain is
    allowed, so a customer cannot point our server at an internal address."""
    host = (raw or "").strip()
    host = re.sub(r"^https://", "", host, flags=re.IGNORECASE).rstrip("/")
    if not host or "/" in host or ":" in host or " " in host:
        raise InvalidStorageConfig("The Pinecone host must be a plain host name such as my-index-abc123.svc.aped-1234.pinecone.io.")
    host = host.lower()
    if not host.endswith(_PINECONE_HOST_SUFFIX):
        raise InvalidStorageConfig("The Pinecone host must end with .pinecone.io.")
    return host


def validate_fields(*, aws_region: str, s3_bucket: str, pinecone_host: str, pinecone_index_name: str, pinecone_namespace: str | None) -> dict:
    """Returns the cleaned non-secret fields, or raises InvalidStorageConfig."""
    region = (aws_region or "").strip()
    if not _REGION_RE.match(region):
        raise InvalidStorageConfig("The AWS region looks wrong. Use a value such as ap-south-1.")
    bucket = (s3_bucket or "").strip()
    if not _BUCKET_RE.match(bucket) or ".." in bucket:
        raise InvalidStorageConfig("The S3 bucket name looks wrong. Use 3 to 63 lower-case letters, digits, dots or hyphens.")
    index_name = (pinecone_index_name or "").strip()
    if not _INDEX_RE.match(index_name):
        raise InvalidStorageConfig("The Pinecone index name looks wrong. Use lower-case letters, digits and hyphens.")
    namespace = (pinecone_namespace or "").strip() or None
    if namespace is not None and not _NAMESPACE_RE.match(namespace):
        raise InvalidStorageConfig("The Pinecone namespace may use only letters, digits, dots, hyphens and underscores.")
    return {
        "aws_region": region,
        "s3_bucket": bucket,
        "pinecone_host": normalise_pinecone_host(pinecone_host),
        "pinecone_index_name": index_name,
        "pinecone_namespace": namespace,
    }


# ---------- live checks (used by the Test button and before Save) ----------

def _s3_client(cfg: CustomStorage):
    import boto3  # local import: keeps the module importable where boto3 is not needed

    return boto3.client(
        "s3",
        region_name=cfg.aws_region,
        aws_access_key_id=cfg.aws_access_key_id,
        aws_secret_access_key=cfg.aws_secret_access_key,
    )


_AWS_CODE_MESSAGES = {
    "InvalidAccessKeyId": "AWS does not recognise this access key ID.",
    "SignatureDoesNotMatch": "The AWS secret access key does not match the access key ID.",
    "NoSuchBucket": "This S3 bucket does not exist in AWS.",
    "AccessDenied": "These AWS keys are not allowed to use this bucket. They need permission to put, get and delete objects.",
    "AllAccessDisabled": "This AWS access has been disabled.",
    "ExpiredToken": "These AWS credentials have expired.",
    "301": "This bucket is in a different AWS region. Choose the bucket's own region.",
    "PermanentRedirect": "This bucket is in a different AWS region. Choose the bucket's own region.",
    "403": "These AWS keys are not allowed to use this bucket.",
    "404": "This S3 bucket does not exist in AWS.",
}


def check_aws(cfg: CustomStorage) -> CheckResult:
    """Really talks to AWS: finds the bucket, writes a tiny marker file, reads it back and deletes it."""
    marker = f"hh-connection-check/{uuid.uuid4()}.txt"
    client = None
    try:
        client = _s3_client(cfg)
        client.head_bucket(Bucket=cfg.s3_bucket)
        client.put_object(Bucket=cfg.s3_bucket, Key=marker, Body=b"Hi & Hello connection check")
        client.get_object(Bucket=cfg.s3_bucket, Key=marker)["Body"].read()
        client.delete_object(Bucket=cfg.s3_bucket, Key=marker)
        return CheckResult(True, "Connected. A test file was written to the bucket and removed again.")
    except Exception as exc:  # noqa: BLE001 - boto3 raises many types; we map the code and never echo values
        code = ""
        response = getattr(exc, "response", None)
        if isinstance(response, dict):
            code = str(response.get("Error", {}).get("Code", ""))
        message = _AWS_CODE_MESSAGES.get(code)
        logger.warning("TENANT_STORAGE_AWS_CHECK_FAILED code=%s type=%s", code or "-", type(exc).__name__)
        if client is not None and not message:
            return CheckResult(False, f"AWS refused the check ({code or type(exc).__name__}).")
        return CheckResult(False, message or "Could not reach AWS. Check the region and your network.")


def check_pinecone(cfg: CustomStorage) -> CheckResult:
    """Really talks to Pinecone: the key works, the index exists with built-in embedding, and its text field matches ours.
    It also says which kind of index it is (`backend`): a classic integrated index ("legacy") or a Documents index
    ("documents"). Anything else is refused with a plain reason. The kind is remembered so the first upload does not have to
    look it up again."""
    try:
        from pinecone import Pinecone

        from app.services import vector_store  # here, not at the top: vector_store imports this module

        client = Pinecone(api_key=cfg.pinecone_api_key)
        index = client.describe_index(cfg.pinecone_index_name)
        fields = getattr(getattr(index, "schema", None), "fields", None)
        if isinstance(fields, dict) and fields:
            kind, problem = vector_store.classify_schema_fields(fields, settings.pinecone_text_field)
            if kind is None:
                return CheckResult(False, problem)
        else:
            # A description without a schema (an older SDK shape): fall back to the old reading of its embed block.
            embed = getattr(index, "embed", None)
            if embed is None:
                return CheckResult(False, "This index has no built-in embedding model. Create it with integrated embedding (llama-text-embed-v2).")
            text_field = (getattr(embed, "field_map", None) or {}).get("text")
            if text_field != settings.pinecone_text_field:
                return CheckResult(
                    False,
                    f"The index text field is '{text_field}', but Hi & Hello writes to '{settings.pinecone_text_field}'. Recreate the index with that text field.",
                )
            kind = vector_store.BACKEND_LEGACY
        client.Index(host=cfg.pinecone_host).describe_index_stats()
        vector_store.remember_backend_kind(cfg.pinecone_api_key, cfg.pinecone_host, kind)
        if kind == vector_store.BACKEND_DOCUMENTS:
            return CheckResult(True, "Connected. This is a Documents index with built-in embedding and the text field matches.", backend=kind)
        return CheckResult(True, "Connected. The index uses built-in embedding and the text field matches.", backend=kind)
    except Exception as exc:  # noqa: BLE001
        status = getattr(exc, "status", None) or getattr(exc, "status_code", None)
        logger.warning("TENANT_STORAGE_PINECONE_CHECK_FAILED status=%s type=%s", status or "-", type(exc).__name__)
        if status in (401, 403):
            return CheckResult(False, "Pinecone rejected this API key.")
        if status == 404:
            return CheckResult(False, "Pinecone could not find this index name.")
        return CheckResult(False, "Could not reach Pinecone. Check the API key, index name and host.")


# ---------- reading a tenant's settings (the hot path: every KB upload, search and delete) ----------

_cache: dict[uuid.UUID, tuple[float, str | None, CustomStorage | None]] = {}
_cache_lock = threading.Lock()


def invalidate(tenant_id: uuid.UUID | None = None) -> None:
    with _cache_lock:
        if tenant_id is None:
            _cache.clear()
        else:
            _cache.pop(tenant_id, None)


def to_custom_storage(row: TenantStorageSettings) -> CustomStorage:
    """Builds the usable settings from a row. Raises TenantStorageError if the secrets cannot be read."""
    secrets = decrypt_secrets(row.tenant_id, row.secrets_enc)
    needed = (row.aws_region, row.s3_bucket, row.pinecone_host, row.pinecone_index_name, *(secrets.get(k) for k in SECRET_FIELDS))
    if not all(needed):
        raise TenantStorageError("This organisation's own storage settings are incomplete. An Admin must save them again in Settings > Database Setup.")
    return CustomStorage(
        aws_region=row.aws_region,
        s3_bucket=row.s3_bucket,
        aws_access_key_id=secrets["aws_access_key_id"],
        aws_secret_access_key=secrets["aws_secret_access_key"],
        pinecone_api_key=secrets["pinecone_api_key"],
        pinecone_host=row.pinecone_host,
        pinecone_index_name=row.pinecone_index_name,
        pinecone_namespace=row.pinecone_namespace,
    )


def _load(tenant_id: uuid.UUID) -> tuple[str | None, CustomStorage | None]:
    """(the company's choice, its own storage when the choice is custom), cached for `tenant_storage_cache_seconds`."""
    now = time.monotonic()
    with _cache_lock:
        hit = _cache.get(tenant_id)
        if hit and hit[0] > now:
            return hit[1], hit[2]
    db = SessionLocal()
    try:
        try:
            choice = storage_choice.get_choice(db, tenant_id).value
        except storage_choice.StorageChoiceMissing:
            choice = None  # the migration is not applied yet: the platform storage, as before it existed
        value = None
        if choice == STORAGE_MODE_CUSTOM:
            # Filtered by tenant explicitly: this session is not bound to a tenant (background code, the voice worker).
            row = db.scalar(select(TenantStorageSettings).where(TenantStorageSettings.tenant_id == tenant_id))
            if row is None:
                raise TenantStorageError("This organisation chose its own storage but has not saved the details. An Admin must save them in Settings > Database Setup.")
            value = to_custom_storage(row)
    finally:
        db.close()
    with _cache_lock:
        _cache[tenant_id] = (now + max(0, settings.tenant_storage_cache_seconds), choice, value)
    return choice, value


def get_custom_storage(tenant_id: uuid.UUID | None) -> CustomStorage | None:
    """The tenant's own storage, or None to use the platform's. Raises TenantStorageError if the tenant chose its own
    storage but it cannot be read (never a silent fallback)."""
    if tenant_id is None:
        return None
    return _load(tenant_id)[1]


def get_choice(tenant_id: uuid.UUID | None) -> str | None:
    """"managed", "custom" or None (not chosen yet), cached like get_custom_storage."""
    if tenant_id is None:
        return None
    return _load(tenant_id)[0]
