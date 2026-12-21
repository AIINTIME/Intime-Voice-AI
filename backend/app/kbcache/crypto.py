"""Per-tenant encryption of cached values.

Same approach as app/tts/clip_crypto.py (one server-held master secret, a key per tenant derived by HKDF, Fernet) with its own HKDF
label, so a Knowledge Base cache key is never the same key as an audio clip key or a contact PII key. Bytes in, bytes out.
A wrong tenant, a changed master key or damaged data raises CacheCryptoError. A missing master key raises CacheKeyMissing.
"""

from __future__ import annotations

import base64
import functools
import uuid

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.config import settings

_HKDF_INFO = b"intime-voice-ai:kb-search-cache:v1"


class CacheCryptoError(Exception):
    """A value cannot be decrypted (wrong tenant key, changed master key or damaged data)."""


class CacheKeyMissing(CacheCryptoError):
    """PII_ENCRYPTION_MASTER_KEY is not set."""


@functools.lru_cache(maxsize=256)
def _fernet(tenant_id: str, master: str) -> Fernet:
    salt = uuid.UUID(tenant_id).bytes
    derived = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=_HKDF_INFO).derive(master.encode())
    return Fernet(base64.urlsafe_b64encode(derived))


def _tenant_fernet(tenant_id) -> Fernet:
    master = settings.pii_encryption_master_key
    if not master:
        raise CacheKeyMissing("PII_ENCRYPTION_MASTER_KEY is not set")
    try:
        return _fernet(str(tenant_id), master)
    except ValueError as exc:  # the tenant id is not a UUID
        raise CacheCryptoError("tenant id is not a UUID") from exc


def encrypt(tenant_id, data: bytes) -> bytes:
    return _tenant_fernet(tenant_id).encrypt(data)


def decrypt(tenant_id, blob: bytes) -> bytes:
    try:
        return _tenant_fernet(tenant_id).decrypt(blob)
    except InvalidToken as exc:
        raise CacheCryptoError("value could not be decrypted") from exc
