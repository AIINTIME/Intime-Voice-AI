"""Per-tenant field-level encryption for customer PII (Contact.name/phone/email — see
app/services/contact_pii.py for the Contact-specific wrappers every real call site should use
instead of reading contact.name/phone/email directly).

No cloud KMS (not ready for AWS yet) and no separate per-tenant key storage either: each tenant's
real key is derived on demand from one server-held master secret (PII_ENCRYPTION_MASTER_KEY) via
HKDF, keyed by tenant_id. A leaked derived key for one tenant doesn't expose another tenant's key
(HKDF is one-way), and there's no "lost the per-tenant key" failure mode, since nothing per-tenant
is stored at all — only the one master secret, same place INTEGRATIONS_ENCRYPTION_KEY already
lives (app/services/secret_box.py), which this deliberately doesn't share: a compromise of one
shouldn't automatically hand over the other.

Existing rows are untouched by design — Contact.pii_encrypted defaults to false (the migration
that added it never rewrites a row), and this module is only ever called for a row already marked
pii_encrypted=True, or at the moment of newly encrypting one. See app/routers/contacts.py for the
write side (encrypt on create/update) and app/services/contact_pii.py for the read side.
"""

import base64
import logging
import uuid

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.config import settings

logger = logging.getLogger("pii_crypto")

# Fixed, not a secret — HKDF's "info" parameter just domain-separates this derivation from any
# other future use of the same master key, the same role a constant label plays in any KDF usage.
_HKDF_INFO = b"intime-voice-ai:contact-pii:v1"


class PiiCryptoError(Exception):
    """Contact PII can't be encrypted or decrypted. Message is safe to show to the user."""


def _master_key_bytes() -> bytes:
    key = settings.pii_encryption_master_key
    if not key:
        raise PiiCryptoError(
            "Encrypting contact data needs PII_ENCRYPTION_MASTER_KEY set in the backend .env "
            "(see .env.example for how to generate one)."
        )
    return key.encode()


def _tenant_fernet(tenant_id: uuid.UUID) -> Fernet:
    derived = HKDF(algorithm=hashes.SHA256(), length=32, salt=tenant_id.bytes, info=_HKDF_INFO).derive(
        _master_key_bytes()
    )
    return Fernet(base64.urlsafe_b64encode(derived))


def encrypt(tenant_id: uuid.UUID, plaintext: str) -> str:
    return _tenant_fernet(tenant_id).encrypt(plaintext.encode()).decode()


def decrypt(tenant_id: uuid.UUID, ciphertext: str) -> str:
    try:
        return _tenant_fernet(tenant_id).decrypt(ciphertext.encode()).decode()
    except InvalidToken as e:
        logger.exception("PII_DECRYPT_FAILED tenant_id=%s", tenant_id)
        raise PiiCryptoError("Could not decrypt contact data — the encryption key may have changed.") from e


def decrypt_if_needed(tenant_id: uuid.UUID, value: str | None, encrypted: bool) -> str | None:
    """The one check every real call site needs: a legacy (pii_encrypted=False) row's value is
    already plain and must be returned as-is, not run through Fernet (it isn't a valid token)."""
    if value is None or not encrypted:
        return value
    return decrypt(tenant_id, value)
