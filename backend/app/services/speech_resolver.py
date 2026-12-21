"""Turns the STT or TTS model an agent saved into what a call needs: the vendor's model name and the API key.

All of it comes from the Super Admin's registry (`sa_stt_*`, `sa_tts_*`). Nothing comes from the server's own `.env` provider keys, and
there is no fallback to them: a model that cannot be resolved fails with a clear error and the caller decides what to do.

What an agent saves in `stt_primary`, `stt_fallback`, `tts_primary_voice` and `tts_fallback_voice` is the model's version code (for
example `deepgram-nova-3`). It is the same text agents already saved, and other parts of the application act on it. A value that is not
the version code of a model allocated to THIS company is refused as "not available", never guessed.

A model resolves only if THIS company may use it, by the same rule the Voice & Models picker uses (agent_model_options._speech_options):
the company allocation of the model is on, the provider and the model are active, the model is not deprecated. These tables have no
provider-level allocation, no period and no endpoint URL: the plugin's own endpoint stays.

SECURITY: the plaintext key is held in `ResolvedSpeech.api_key`, which is left out of repr/str so a log line or a traceback never prints
it. The credential columns are selected here and nowhere else in this application's registry code.
"""

from __future__ import annotations

import json
import logging
import uuid
from dataclasses import dataclass, field

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.providers.errors import ProviderNotConfigured
from app.services import agent_model_options as registry
from app.services.provider_key_crypto import EncryptionKeyMissing, KeyUnreadable, decrypt_provider_secret

logger = logging.getLogger("speech_resolver")

PICK_AGAIN = "Pick the model again in Agent Studio, Voice & Models."
_LABEL = {"stt": "speech-to-text", "tts": "text-to-speech"}


class SpeechResolveError(ProviderNotConfigured):
    """A speech model that cannot be used for a call. Subclasses ProviderNotConfigured, like the LLM errors. `str(error)` is safe to show:
    it never contains a key."""

    def __init__(self, message: str, version_code: str | None = None):
        Exception.__init__(self, message)
        self.provider_id = version_code or ""


class SpeechNotSelected(SpeechResolveError):
    pass


class SpeechNotAllocated(SpeechResolveError):
    pass


class SpeechUnsupportedProvider(SpeechResolveError):
    pass


class SpeechNoKey(SpeechResolveError):
    pass


class SpeechKeyUnreadable(SpeechResolveError):
    pass


@dataclass(frozen=True)
class ResolvedSpeech:
    kind: str  # "stt" or "tts"
    version_code: str  # the saved value, picks the vendor branch in app/livekit/provider_mapping.py
    model_code: str | None  # the name the vendor's API expects, None when the Super Admin's row says "no model provided"
    api_key: str = field(repr=False)  # plaintext, in memory only

    def __repr__(self) -> str:
        return f"ResolvedSpeech(kind={self.kind!r}, version={self.version_code!r}, model={self.model_code!r}, api_key=<hidden>)"

    __str__ = __repr__


def _api_key_from(plaintext: bytes) -> str:
    """The stored credentials are JSON with an `api_key` field. A bare key (no JSON) is accepted too."""
    text = plaintext.decode("utf-8", errors="strict").strip()
    try:
        data = json.loads(text)
    except ValueError:
        return text
    if isinstance(data, dict):
        value = data.get("api_key")
        return value.strip() if isinstance(value, str) else ""
    return text if isinstance(data, str) else ""


def resolve_speech(db: Session, tenant_id: uuid.UUID, kind: str, version_code: str | None) -> ResolvedSpeech:
    """The saved `version_code` of one company as a ResolvedSpeech. Raises a SpeechResolveError subclass when it cannot be used."""
    if kind not in registry.SPEECH:
        raise ValueError(f"unknown speech kind {kind!r}")
    label = _LABEL[kind]
    if not version_code:
        raise SpeechNotSelected(f"No {label} model is selected for this agent. {PICK_AGAIN}")

    t = registry.SPEECH[kind]
    providers, versions, models, allocations = t["providers"], t["versions"], t["models"], t["allocations"]
    stmt = (
        sa.select(
            providers.c.id.label("provider_id"), providers.c.display_name.label("provider_name"), models.c.model_code,
            models.c.display_name.label("model_name"),
            sa.literal_column(f"sa_{kind}_providers.encrypted_credentials", type_=sa.LargeBinary).label("ciphertext"),
            sa.literal_column(f"sa_{kind}_providers.encryption_nonce", type_=sa.LargeBinary).label("nonce"),
        )
        .select_from(
            models.join(providers, providers.c.id == models.c.provider_id)
            .join(versions, versions.c.id == models.c.version_id)
            .join(allocations, sa.and_(allocations.c.model_id == models.c.id, allocations.c.tenant_id == tenant_id))
        )
        .where(
            versions.c.version_code == version_code,
            allocations.c.is_enabled.is_(True),
            providers.c.is_active.is_(True),
            models.c.is_active.is_(True),
            models.c.is_deprecated.is_(False),
        )
        .order_by(providers.c.sort_order, models.c.sort_order, models.c.display_name)
        .limit(1)
    )
    row = db.execute(stmt).first()
    if row is None:
        raise SpeechNotAllocated(f"The selected {label} model is not allocated to your organization. {PICK_AGAIN}", version_code)
    if version_code not in registry._known_speech_ids(kind):
        raise SpeechUnsupportedProvider(f"The {label} model '{version_code}' is not supported by this application yet.", version_code)
    if not row.ciphertext or not row.nonce:
        raise SpeechNoKey(f"No API key is set for the {label} provider '{row.provider_name}'. Ask the platform administrator to set it.", version_code)
    try:
        plaintext = decrypt_provider_secret(row.ciphertext, row.nonce, row.provider_id)
    except EncryptionKeyMissing:
        logger.error("LLM_KEY_ENCRYPTION_KEY is missing or invalid: stored provider keys cannot be opened")
        raise SpeechKeyUnreadable("The server cannot open the stored provider keys (encryption key not configured).", version_code) from None
    except KeyUnreadable:
        logger.error("SPEECH_KEY_UNREADABLE kind=%s provider=%s: the stored key does not open with the configured encryption key", kind, row.provider_name)
        raise SpeechKeyUnreadable(f"The stored API key for '{row.provider_name}' could not be read. Ask the platform administrator to set it again.", version_code) from None
    api_key = _api_key_from(plaintext)
    if not api_key:
        raise SpeechNoKey(f"The stored API key for '{row.provider_name}' is empty.", version_code)
    name = (row.model_code or "").strip()
    no_model = not name or (row.model_name or "").strip().lower() == registry._NO_MODEL or name.lower() == registry._NO_MODEL
    return ResolvedSpeech(kind, version_code, None if no_model else name, api_key)


def resolve_stt(db: Session, tenant_id: uuid.UUID, version_code: str | None) -> ResolvedSpeech:
    return resolve_speech(db, tenant_id, "stt", version_code)


def resolve_tts(db: Session, tenant_id: uuid.UUID, version_code: str | None) -> ResolvedSpeech:
    return resolve_speech(db, tenant_id, "tts", version_code)


def resolve_speech_for_tenant(tenant_id: uuid.UUID, kind: str, version_code: str | None) -> ResolvedSpeech:
    """Same, on its own short read-only session, for code that has no session at hand (the preview routes)."""
    from app.database import SessionLocal

    with SessionLocal() as db:
        try:
            return resolve_speech(db, tenant_id, kind, version_code)
        finally:
            db.rollback()  # a read: never leave a transaction open
