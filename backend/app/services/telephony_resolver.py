"""Turns a phone carrier key (twilio/vobiz/avoxi/telnyx) into the field values `app/services/number_providers/*.py` needs.

All of it comes from the Super Admin's registry (`sa_telephony_providers`). Nothing comes from this server's own `.env` any more,
and there is no fallback to it: a carrier with no row, no credentials, or switched off is simply not enabled - the number_providers
package decides what to do with that (list it as "not configured", skip it when buying).

Unlike the LLM/STT/TTS resolvers this is not per-tenant: there is no per-tenant carrier choice today, so this reads one shared,
platform-wide table with no tenant_id filter.

SECURITY: the plaintext fields are held only in memory for the length of one request and are never logged. The credential columns
are selected here and nowhere else in this application's registry code (see app/models/sa_registry.py's own docstring on that rule).
"""

from __future__ import annotations

import json
import logging

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.services.provider_key_crypto import EncryptionKeyMissing, KeyUnreadable, decrypt_telephony_secret

logger = logging.getLogger("telephony_resolver")

_TABLE = sa.table(
    "sa_telephony_providers",
    sa.column("id", sa.Uuid),
    sa.column("provider_key", sa.String),
    sa.column("is_active", sa.Boolean),
    sa.column("sort_order", sa.Integer),
    sa.column("encrypted_credentials", sa.LargeBinary),
    sa.column("encryption_nonce", sa.LargeBinary),
)


def _rows(db: Session, *, active_only: bool) -> list[sa.Row]:
    stmt = sa.select(_TABLE).order_by(_TABLE.c.sort_order, _TABLE.c.provider_key)
    if active_only:
        stmt = stmt.where(_TABLE.c.is_active.is_(True))
    return db.execute(stmt).all()


def active_provider_keys(db: Session) -> list[str]:
    """provider_key of every carrier switched on by the Super Admin, in sort_order. Empty if none are configured yet."""
    return [row.provider_key for row in _rows(db, active_only=True)]


def provider_credentials(db: Session, provider_key: str) -> dict[str, str]:
    """The saved field values for one carrier, decrypted. `{}` when the carrier has no row, no credentials, or the stored
    value cannot be opened (logged, never raised - a missing/bad key must read as "not configured", not crash a request)."""
    row = db.execute(sa.select(_TABLE).where(_TABLE.c.provider_key == provider_key)).first()
    if row is None or not row.encrypted_credentials or not row.encryption_nonce:
        return {}
    try:
        plaintext = decrypt_telephony_secret(row.encrypted_credentials, row.encryption_nonce, row.id)
    except EncryptionKeyMissing:
        logger.error("TELEPHONY_ENCRYPTION_KEY is missing or invalid: stored telephony credentials cannot be opened")
        return {}
    except KeyUnreadable:
        logger.error("TELEPHONY_CRED_UNREADABLE provider=%s: the stored credentials do not open with the configured encryption key", provider_key)
        return {}
    try:
        data = json.loads(plaintext.decode("utf-8", errors="strict"))
    except ValueError:
        return {}
    return {k: v for k, v in data.items() if isinstance(k, str) and isinstance(v, str)} if isinstance(data, dict) else {}


def active_provider_keys_standalone() -> list[str]:
    """Same as active_provider_keys, on its own short read-only session, for code with no session at hand."""
    from app.database import SessionLocal

    with SessionLocal() as db:
        try:
            return active_provider_keys(db)
        finally:
            db.rollback()  # a read: never leave a transaction open


def provider_credentials_standalone(provider_key: str) -> dict[str, str]:
    from app.database import SessionLocal

    with SessionLocal() as db:
        try:
            return provider_credentials(db, provider_key)
        finally:
            db.rollback()  # a read: never leave a transaction open
