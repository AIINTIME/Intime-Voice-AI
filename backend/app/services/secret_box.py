"""Encrypts connector credentials at rest (Fernet = AES-128-CBC + HMAC-SHA256, authenticated).

The key lives in the server environment (INTEGRATIONS_ENCRYPTION_KEY), not the database, so a copy of
the database alone doesn't expose the Salesforce / Microsoft / Google / SQL credentials in it.
"""

import json

from cryptography.fernet import Fernet, InvalidToken

from app.config import settings


class SecretBoxError(Exception):
    """Credentials can't be stored or read. The message is safe to show to the user."""


def _fernet() -> Fernet:
    key = settings.integrations_encryption_key
    if not key:
        raise SecretBoxError(
            "Saving credentials needs INTEGRATIONS_ENCRYPTION_KEY set in the backend .env "
            "(see .env.example for how to generate one)."
        )
    try:
        return Fernet(key.encode())
    except (ValueError, TypeError) as e:
        raise SecretBoxError("INTEGRATIONS_ENCRYPTION_KEY isn't a valid Fernet key.") from e


def encrypt_json(data: dict) -> str:
    return _fernet().encrypt(json.dumps(data).encode()).decode()


def decrypt_json(token: str | None) -> dict:
    if not token:
        return {}
    try:
        return json.loads(_fernet().decrypt(token.encode()))
    except InvalidToken as e:
        raise SecretBoxError(
            "Saved credentials couldn't be decrypted — INTEGRATIONS_ENCRYPTION_KEY has changed. Re-enter them."
        ) from e
