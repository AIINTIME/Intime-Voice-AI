"""Opens the provider API keys the Super Admin application stores in its `sa_llm_providers`, `sa_stt_providers`, `sa_tts_providers`
and `sa_telephony_providers` rows.

Format (read from the real rows, not guessed): AES-256-GCM. The key is `settings.llm_key_encryption_key` (base64 of 32 bytes). The nonce
is the row's `encryption_nonce` (12 bytes). The associated data is the provider row's id as text, so a ciphertext copied onto another
provider's row does not open.

This application only DECRYPTS. The plaintext lives in memory for the length of one call set-up and is never logged, stored or returned by
any route. Nothing here encrypts, and nothing writes to an `sa_` table.
"""

from __future__ import annotations

import base64
import binascii
import uuid

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.config import settings


class EncryptionKeyMissing(Exception):
    """LLM_KEY_ENCRYPTION_KEY is not set, or is not 32 bytes of base64. Fixed by whoever deploys this application."""


class KeyUnreadable(Exception):
    """The stored value does not open with this key: wrong key, a damaged row, or a row copied from another provider."""


def _master_key() -> bytes:
    raw = (settings.llm_key_encryption_key or "").strip()
    if not raw:
        raise EncryptionKeyMissing("LLM_KEY_ENCRYPTION_KEY is not set")
    padded = raw + "=" * (-len(raw) % 4)
    for decode in (base64.b64decode, base64.urlsafe_b64decode):
        try:
            key = decode(padded)
        except (binascii.Error, ValueError):
            continue
        if len(key) == 32:
            return key
    raise EncryptionKeyMissing("LLM_KEY_ENCRYPTION_KEY is not 32 bytes of base64")


def decrypt_provider_secret(ciphertext: bytes, nonce: bytes, provider_id: uuid.UUID | str) -> bytes:
    """The plaintext stored for one provider row. Raises EncryptionKeyMissing or KeyUnreadable, never returns a partial value."""
    key = _master_key()
    try:
        return AESGCM(key).decrypt(bytes(nonce), bytes(ciphertext), str(provider_id).encode())
    except (InvalidTag, ValueError) as exc:
        raise KeyUnreadable("the stored key does not open with the configured encryption key") from exc
