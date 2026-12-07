"""Per-tenant encryption for cached audio clips (H12).

Same approach as app/services/pii_crypto.py (one server-held master secret, a per-tenant key derived by HKDF, Fernet), with
its own HKDF label so a clip key is never the same key as a contact-PII key. Bytes in, bytes out. A wrong tenant, a changed
master key or a corrupt blob raises ClipCryptoError. A missing master key raises ClipKeyMissing, which the cache treats as
"do not touch the stored entry".

[TO CONFIRM with Subhodip] This is a thin stand-in for the TenantCrypto interface. Swap the class, keep the two methods.
"""

from __future__ import annotations

import base64
import functools
import uuid

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.config import settings

_HKDF_INFO = b"intime-voice-ai:tts-audio-cache:v1"


class ClipCryptoError(Exception):
    """A clip cannot be decrypted (wrong tenant key, changed master key or corrupt data)."""


class ClipKeyMissing(ClipCryptoError):
    """PII_ENCRYPTION_MASTER_KEY is not set. Nothing can have been stored with it."""


@functools.lru_cache(maxsize=256)
def _fernet(tenant_id: str, master: str) -> Fernet:
    salt = uuid.UUID(tenant_id).bytes
    derived = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=_HKDF_INFO).derive(master.encode())
    return Fernet(base64.urlsafe_b64encode(derived))


def _tenant_fernet(tenant_id) -> Fernet:
    master = settings.pii_encryption_master_key
    if not master:
        raise ClipKeyMissing("PII_ENCRYPTION_MASTER_KEY is not set")
    try:
        return _fernet(str(tenant_id), master)
    except ValueError as exc:  # tenant id is not a UUID
        raise ClipCryptoError("tenant id is not a UUID") from exc


class ClipCrypto:
    def encrypt(self, tenant_id, data: bytes) -> bytes:
        return _tenant_fernet(tenant_id).encrypt(data)

    def decrypt(self, tenant_id, blob: bytes) -> bytes:
        try:
            return _tenant_fernet(tenant_id).decrypt(blob)
        except InvalidToken as exc:
            raise ClipCryptoError("clip could not be decrypted") from exc
