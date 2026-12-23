"""Turns the LLM model an agent saved into everything a call needs: the vendor's model name, the endpoint URL and the API key.

All of it comes from the Super Admin's registry (`sa_llm_*`). Nothing comes from the server's own `.env` provider keys, and there is no
fallback to them: a model that cannot be resolved fails with a clear error (see the classes below), and the caller decides what to do.

What an agent saves in `llm_primary` / `llm_fallback` is the model's id in `sa_llm_models` (a uuid as text). A value that is not one of
those (the old hardcoded names) is refused as "not available", never guessed.

A model resolves only if THIS company may use it, by the same rule the Voice & Models picker uses (agent_model_options.llm_eligible_*):
the company allocation of the model and of its provider are on, both are active, the model is not deprecated, the allocation period
covers now. Another company's model id never resolves, even if the id is valid.

SECURITY: the plaintext key is held in `ResolvedLLM.api_key`, which is left out of repr/str so a log line or a traceback never prints it.
The key columns are selected here and nowhere else in this application's registry code.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import urlparse

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.providers.errors import ProviderNotConfigured
from app.services import agent_model_options as registry
from app.services.provider_key_crypto import EncryptionKeyMissing, KeyUnreadable, decrypt_provider_secret

logger = logging.getLogger("llm_resolver")

PICK_AGAIN = "Pick the model again in Agent Studio, Voice & Models."


class LLMResolveError(ProviderNotConfigured):
    """A model that cannot be used for a call. Subclasses ProviderNotConfigured so the places that already skip "a provider that is not
    usable" and try the fallback (test reply, evaluation, lead scoring, post-call analysis, regression tests, greeting) keep doing so.
    `str(error)` is safe to show: it never contains a key."""

    def __init__(self, message: str, model_id: str | None = None):
        Exception.__init__(self, message)
        self.provider_id = model_id or ""


class LLMNotSelected(LLMResolveError):
    pass


class LLMNotAllocated(LLMResolveError):
    pass


class LLMUnsupportedProvider(LLMResolveError):
    pass


class LLMNoKey(LLMResolveError):
    pass


class LLMKeyUnreadable(LLMResolveError):
    pass


@dataclass(frozen=True)
class ResolvedLLM:
    model_id: str  # the saved value (the model's id in the registry)
    provider_code: str  # the Super Admin's provider_code: openai, anthropic, google, groq, openrouter, deepseek
    model_code: str  # the name the vendor's API expects
    base_url: str | None  # the endpoint stored on the model row, None when the row has none
    api_key: str = field(repr=False)  # plaintext, in memory only

    def __repr__(self) -> str:
        return f"ResolvedLLM(provider={self.provider_code!r}, model={self.model_code!r}, base_url={self.base_url!r}, api_key=<hidden>)"

    __str__ = __repr__


def vendor_model_name(provider_code: str, model_code: str) -> str:
    """The name the vendor's API knows. The Super Admin once stored this application's own ids ("openai-gpt-4o-mini") as the model
    code; OpenAI answers those with 404 model_not_found. For provider "openai" only, a leading "openai-" is dropped and the change is
    logged, so a row that regresses still works and shows up in the logs. Any other provider, and any other name, is returned as stored
    (Groq's "openai/gpt-oss-120b" and OpenRouter's "openai/gpt-4o" are real names)."""
    if provider_code == "openai" and model_code.startswith("openai-"):
        fixed = model_code[len("openai-"):]
        logger.warning("LLM_MODEL_CODE_FIXED provider=openai stored=%r sent=%r: correct the model code in the Super Admin registry", model_code, fixed)
        return fixed
    return model_code


def deepseek_protocol(base_url: str | None) -> str:
    """Which wire protocol a DeepSeek model speaks, from the URL stored on the model: "anthropic" when the path ends in /anthropic
    (https://api.deepseek.com/anthropic), otherwise "openai" (https://api.deepseek.com). One rule for the live call path and the text path."""
    path = urlparse(base_url or "").path.rstrip("/").lower()
    return "anthropic" if path.endswith("/anthropic") else "openai"


def resolve_llm(db: Session, tenant_id: uuid.UUID, model_id: str | None, now: datetime | None = None) -> ResolvedLLM:
    """The saved `model_id` of one company as a ResolvedLLM. Raises an LLMResolveError subclass when it cannot be used."""
    if not model_id:
        raise LLMNotSelected(f"No LLM model is selected for this agent. {PICK_AGAIN}")
    try:
        wanted = uuid.UUID(str(model_id))
    except ValueError:
        raise LLMNotAllocated(f"The saved LLM model is no longer available. {PICK_AGAIN}", str(model_id)) from None

    P, M = registry.LLM_PROVIDERS, registry.LLM_MODELS
    stmt = (
        sa.select(
            P.c.id.label("provider_id"), P.c.provider_code, M.c.model_code,
            sa.literal_column("sa_llm_models.api_base_url").label("base_url"),
            sa.literal_column("sa_llm_providers.encrypted_api_key", type_=sa.LargeBinary).label("ciphertext"),
            sa.literal_column("sa_llm_providers.encryption_nonce", type_=sa.LargeBinary).label("nonce"),
        )
        .select_from(registry.llm_eligible_from(tenant_id))
        .where(M.c.id == wanted, *registry.llm_eligible_where(now or datetime.now(timezone.utc)))
    )
    row = db.execute(stmt).first()
    if row is None:
        raise LLMNotAllocated(f"The selected LLM model is not allocated to your organization. {PICK_AGAIN}", str(model_id))
    if row.provider_code not in registry.SUPPORTED_LLM_PROVIDERS:
        raise LLMUnsupportedProvider(f"The LLM provider '{row.provider_code}' is not supported by this application yet.", str(model_id))
    if not row.ciphertext or not row.nonce:
        raise LLMNoKey(f"No API key is set for the LLM provider '{row.provider_code}'. Ask the platform administrator to set it.", str(model_id))
    try:
        plaintext = decrypt_provider_secret(row.ciphertext, row.nonce, row.provider_id)
    except EncryptionKeyMissing:
        logger.error("LLM_KEY_ENCRYPTION_KEY is missing or invalid: stored provider keys cannot be opened")
        raise LLMKeyUnreadable("The server cannot open the stored provider keys (encryption key not configured).", str(model_id)) from None
    except KeyUnreadable:
        logger.error("LLM_KEY_UNREADABLE provider=%s: the stored key does not open with the configured encryption key", row.provider_code)
        raise LLMKeyUnreadable(f"The stored API key for '{row.provider_code}' could not be read. Ask the platform administrator to set it again.", str(model_id)) from None
    api_key = plaintext.decode("utf-8", errors="strict").strip()
    if not api_key:
        raise LLMNoKey(f"The stored API key for '{row.provider_code}' is empty.", str(model_id))
    return ResolvedLLM(str(model_id), row.provider_code, vendor_model_name(row.provider_code, row.model_code), (row.base_url or None), api_key)


def resolve_llm_for_tenant(tenant_id: uuid.UUID, model_id: str | None) -> ResolvedLLM:
    """Same, on its own short read-only session, for code that has no session at hand (the voice worker, background jobs)."""
    from app.database import SessionLocal

    with SessionLocal() as db:
        try:
            return resolve_llm(db, tenant_id, model_id)
        finally:
            db.rollback()  # a read: never leave a transaction open
