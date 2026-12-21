"""The LLM, STT and TTS models the platform (Super Admin application) allocated to one company, grouped by provider.

Backs the Provider then Model pickers of Agent Studio > Agents > Voice & Models. The data is read straight from the Super Admin's
registry tables (`sa_llm_*`, `sa_stt_*`, `sa_tts_*`). This application only READS them. It never writes to them.

SECURITY: no API key or credential column is ever selected here. Whether a provider has a stored key is answered inside the
database (`... IS NOT NULL`), so the key bytes never reach this process. The Table objects below are on their own MetaData, so
they are never created or migrated by this application, and they do not list any key column.

What a company may pick (all must hold):
  * LLM: the company allocation of the model is on, the company allocation of its provider is on, the provider and the model are
    active, the model is not deprecated, and the allocation period covers now.
  * STT and TTS: the company allocation of the model is on, the provider and the model are active, the model is not deprecated.
    (These tables have no provider-level allocation and no period.)

What the picker saves for an option:
  * LLM: the model's id in `sa_llm_models` (the model_code of the Super Admin is not always the vendor's own model name).
  * STT and TTS: the version code of the model, for example `deepgram-nova-3`. It is the same text agents already save, and
    other parts of the application act on it.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

import sqlalchemy as sa
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

logger = logging.getLogger("agent_model_options")

# The LLM providers this application can call. Keyed by the Super Admin's provider_code.
SUPPORTED_LLM_PROVIDERS = frozenset({"openai", "anthropic", "google", "groq", "openrouter", "deepseek"})

NO_KEY_REASON = "No key set by the Super Admin"
UNSUPPORTED_REASON = "Not supported yet"
_NO_MODEL = "no model provided"

_md = sa.MetaData()  # separate from the application's tables: never created or migrated here


def _table(name: str, *columns: sa.Column) -> sa.Table:
    return sa.Table(name, _md, *columns)


def _id() -> sa.Column:
    return sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True)


def _uuid(name: str) -> sa.Column:
    return sa.Column(name, sa.Uuid(as_uuid=True))


def _text(name: str) -> sa.Column:
    return sa.Column(name, sa.String)


def _bool(name: str) -> sa.Column:
    return sa.Column(name, sa.Boolean)


def _int(name: str) -> sa.Column:
    return sa.Column(name, sa.Integer)


LLM_PROVIDERS = _table("sa_llm_providers", _id(), _text("provider_code"), _text("display_name"), _bool("is_active"), _int("sort_order"))
LLM_MODELS = _table(
    "sa_llm_models", _id(), _uuid("provider_id"), _text("model_code"), _text("display_name"), _bool("is_active"),
    _bool("is_deprecated"), _int("sort_order"),
)
LLM_ALLOCATIONS = _table(
    "sa_tenant_llm_allocations", _id(), _uuid("tenant_id"), _uuid("model_id"), _bool("is_enabled"),
    sa.Column("period_start", sa.DateTime(timezone=True)), sa.Column("period_end", sa.DateTime(timezone=True)),
)
LLM_PROVIDER_ALLOCATIONS = _table("sa_tenant_llm_provider_allocations", _id(), _uuid("tenant_id"), _uuid("provider_id"), _bool("is_enabled"))


def _speech_tables(kind: str) -> dict[str, sa.Table]:
    return {
        "providers": _table(f"sa_{kind}_providers", _id(), _text("display_name"), _bool("is_active"), _int("sort_order")),
        "versions": _table(f"sa_{kind}_provider_versions", _id(), _uuid("provider_id"), _text("version_code")),
        "models": _table(
            f"sa_{kind}_models", _id(), _uuid("provider_id"), _text("model_code"), _text("display_name"), _uuid("version_id"),
            _bool("is_active"), _bool("is_deprecated"), _int("sort_order"),
        ),
        "allocations": _table(f"sa_tenant_{kind}_allocations", _id(), _uuid("tenant_id"), _uuid("model_id"), _bool("is_enabled")),
    }


SPEECH = {"stt": _speech_tables("stt"), "tts": _speech_tables("tts")}


def _group(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Rows already ordered by provider then model -> [{id, name, models: [...]}]. A model that appears twice (two allocation rows) is kept once."""
    providers: dict[str, dict[str, Any]] = {}
    seen: set[str] = set()
    for row in rows:
        if row["model_id"] in seen:
            continue
        seen.add(row["model_id"])
        provider = providers.setdefault(row["provider_id"], {"id": row["provider_id"], "name": row["provider_name"], "models": []})
        if not row["has_key"]:
            configured, reason = False, NO_KEY_REASON
        elif not row["supported"]:
            configured, reason = False, UNSUPPORTED_REASON
        else:
            configured, reason = True, None
        provider["models"].append({"id": row["model_id"], "label": row["label"], "configured": configured, "reason": reason})
    return list(providers.values())


def llm_eligible_from(tenant_id: uuid.UUID) -> sa.Join:
    """The tables an LLM model must be joined to for `tenant_id`: its provider, the company's allocation of the model and of the provider.
    One definition of "may this company use this model", shared by the picker list and by app/services/llm_resolver.py."""
    return (
        LLM_MODELS.join(LLM_PROVIDERS, LLM_PROVIDERS.c.id == LLM_MODELS.c.provider_id)
        .join(LLM_ALLOCATIONS, sa.and_(LLM_ALLOCATIONS.c.model_id == LLM_MODELS.c.id, LLM_ALLOCATIONS.c.tenant_id == tenant_id))
        .join(
            LLM_PROVIDER_ALLOCATIONS,
            sa.and_(LLM_PROVIDER_ALLOCATIONS.c.provider_id == LLM_PROVIDERS.c.id, LLM_PROVIDER_ALLOCATIONS.c.tenant_id == tenant_id),
        )
    )


def llm_eligible_where(now: datetime) -> list[sa.ColumnElement[bool]]:
    return [
        LLM_ALLOCATIONS.c.is_enabled.is_(True),
        LLM_PROVIDER_ALLOCATIONS.c.is_enabled.is_(True),
        LLM_PROVIDERS.c.is_active.is_(True),
        LLM_MODELS.c.is_active.is_(True),
        LLM_MODELS.c.is_deprecated.is_(False),
        sa.or_(LLM_ALLOCATIONS.c.period_start.is_(None), LLM_ALLOCATIONS.c.period_start <= now),
        sa.or_(LLM_ALLOCATIONS.c.period_end.is_(None), LLM_ALLOCATIONS.c.period_end >= now),
    ]


def _llm_options(db: Session, tenant_id: uuid.UUID, now: datetime) -> list[dict[str, Any]]:
    # Evaluated in the database. The key column is never selected: only whether it is empty.
    has_key = sa.literal_column("sa_llm_providers.encrypted_api_key IS NOT NULL").label("has_key")
    stmt = (
        sa.select(
            LLM_PROVIDERS.c.id.label("pid"), LLM_PROVIDERS.c.provider_code, LLM_PROVIDERS.c.display_name.label("pname"),
            LLM_MODELS.c.id.label("mid"), LLM_MODELS.c.display_name.label("mname"), has_key,
        )
        .select_from(llm_eligible_from(tenant_id))
        .where(*llm_eligible_where(now))
        .order_by(LLM_PROVIDERS.c.sort_order, LLM_PROVIDERS.c.display_name, LLM_MODELS.c.sort_order, LLM_MODELS.c.display_name)
    )
    rows = [
        {
            "provider_id": str(r.pid), "provider_name": r.pname, "model_id": str(r.mid), "label": r.mname,
            "has_key": bool(r.has_key), "supported": r.provider_code in SUPPORTED_LLM_PROVIDERS,
        }
        for r in db.execute(stmt)
    ]
    return _group(rows)


def _known_speech_ids(kind: str) -> set[str]:
    """The version codes this application has code for (an adapter in app/providers/{stt,tts}/registry.py)."""
    if kind == "stt":
        from app.providers.stt.registry import list_providers
    else:
        from app.providers.tts.registry import list_providers
    return {p["id"] for p in list_providers()}


def _speech_options(db: Session, tenant_id: uuid.UUID, kind: str) -> list[dict[str, Any]]:
    t = SPEECH[kind]
    providers, versions, models, allocations = t["providers"], t["versions"], t["models"], t["allocations"]
    has_key = sa.literal_column(f"sa_{kind}_providers.encrypted_credentials IS NOT NULL").label("has_key")
    stmt = (
        sa.select(
            providers.c.id.label("pid"), providers.c.display_name.label("pname"), models.c.display_name.label("mname"),
            versions.c.version_code, has_key,
        )
        .select_from(
            models.join(providers, providers.c.id == models.c.provider_id)
            .join(versions, versions.c.id == models.c.version_id)
            .join(allocations, sa.and_(allocations.c.model_id == models.c.id, allocations.c.tenant_id == tenant_id))
        )
        .where(
            allocations.c.is_enabled.is_(True),
            providers.c.is_active.is_(True),
            models.c.is_active.is_(True),
            models.c.is_deprecated.is_(False),
        )
        .order_by(providers.c.sort_order, providers.c.display_name, models.c.sort_order, models.c.display_name)
    )
    known = _known_speech_ids(kind)
    rows = [
        {
            "provider_id": str(r.pid), "provider_name": r.pname, "model_id": r.version_code,
            "label": "Default" if (r.mname or "").strip().lower() == _NO_MODEL else r.mname,
            "has_key": bool(r.has_key), "supported": r.version_code in known,
        }
        for r in db.execute(stmt)
    ]
    return _group(rows)


def list_allocated(db: Session, tenant_id: uuid.UUID, now: datetime | None = None) -> dict[str, list[dict[str, Any]]]:
    """{"llm": [...], "stt": [...], "tts": [...]}, each a list of {id, name, models: [{id, label, configured, reason}]}.

    A database without the Super Admin's registry tables gives empty lists (one warning per kind), not an error."""
    now = now or datetime.now(timezone.utc)
    result: dict[str, list[dict[str, Any]]] = {}
    for kind in ("llm", "stt", "tts"):
        try:
            result[kind] = _llm_options(db, tenant_id, now) if kind == "llm" else _speech_options(db, tenant_id, kind)
        except (ProgrammingError, OperationalError):
            db.rollback()
            logger.warning("ALLOCATED_MODELS_TABLES_MISSING the %s registry tables are not in the database: no models are offered", kind)
            result[kind] = []
    return result
