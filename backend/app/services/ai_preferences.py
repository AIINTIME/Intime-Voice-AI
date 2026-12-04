"""Settings > Model & AI Preferences: what a company may use, and the default its Admin chose.

What a company may use comes from the Super Admin's tables (app/models/sa_registry.py), read only. A company may use:
  LLM  a model when: the company's allocation of the model is on, AND its allocation of the model's provider is on, AND the
       model and the provider are active, AND the model is not deprecated, AND the allocation's period (if any) covers now.
  STT / TTS  a model under the same rules (no period). A provider that has one usable model shows by its name. A provider
       that has several shows each model ("Cartesia, ink-whisper").
The Admin only picks from that list. The choice is kept in `tenant_ai_defaults` (app/models/ai_defaults.py).

These tables are not ORM models, so the tenant guard does not filter them: every query here filters `tenant_id` itself.
Nothing here selects a key, credential or balance column."""

import logging
import uuid
from datetime import datetime, timezone

import sqlalchemy as sa
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.ai_defaults import AI_KINDS, TenantAiDefault
from app.models import sa_registry as t
from app.services import ai_id_map

logger = logging.getLogger("ai_preferences")
audit_logger = logging.getLogger("audit.ai_preferences")

# agent column(s) that hold each kind's choice
_AGENT_FIELDS = {
    "llm": ("llm_primary", "llm_fallback"),
    "stt": ("stt_primary", "stt_fallback"),
    "tts": ("tts_primary_voice", "tts_fallback_voice"),
}


# ---------------------------------------------------------------- what the company may use


def _llm_rows(db: Session, tenant_id: uuid.UUID):
    now = datetime.now(timezone.utc)
    a, m, p, pa = t.sa_tenant_llm_allocations, t.sa_llm_models, t.sa_llm_providers, t.sa_tenant_llm_provider_allocations
    stmt = (
        select(m.c.model_code, m.c.display_name, m.c.sort_order, p.c.display_name.label("provider_name"), p.c.sort_order.label("provider_order"))
        .select_from(
            a.join(m, m.c.id == a.c.model_id)
            .join(p, p.c.id == m.c.provider_id)
            .join(pa, sa.and_(pa.c.provider_id == m.c.provider_id, pa.c.tenant_id == a.c.tenant_id))
        )
        .where(
            a.c.tenant_id == tenant_id,
            a.c.is_enabled.is_(True),
            pa.c.is_enabled.is_(True),
            m.c.is_active.is_(True),
            m.c.is_deprecated.is_(False),
            p.c.is_active.is_(True),
            sa.or_(a.c.period_start.is_(None), a.c.period_start <= now),
            sa.or_(a.c.period_end.is_(None), a.c.period_end > now),
        )
    )
    return db.execute(stmt).all()


def _speech_rows(db: Session, tenant_id: uuid.UUID, kind: str):
    a, m, p, pa = (
        (t.sa_tenant_stt_allocations, t.sa_stt_models, t.sa_stt_providers, t.sa_tenant_stt_provider_allocations)
        if kind == "stt"
        else (t.sa_tenant_tts_allocations, t.sa_tts_models, t.sa_tts_providers, t.sa_tenant_tts_provider_allocations)
    )
    stmt = (
        select(m.c.model_code, m.c.display_name, m.c.sort_order, p.c.display_name.label("provider_name"), p.c.sort_order.label("provider_order"))
        .select_from(
            a.join(m, m.c.id == a.c.model_id)
            .join(p, p.c.id == m.c.provider_id)
            .join(pa, sa.and_(pa.c.provider_id == m.c.provider_id, pa.c.tenant_id == a.c.tenant_id))
        )
        .where(
            a.c.tenant_id == tenant_id,
            a.c.is_enabled.is_(True),
            pa.c.is_enabled.is_(True),
            m.c.is_active.is_(True),
            m.c.is_deprecated.is_(False),
            p.c.is_active.is_(True),
        )
    )
    return db.execute(stmt).all()


def list_options(db: Session, tenant_id: uuid.UUID, kind: str) -> list[dict]:
    """The options this company may choose for `kind`: [{"id", "label", "provider"}], in the Super Admin's order. Models that
    have no entry in ai_id_map.py are left out and logged."""
    if kind == "llm":
        found = []
        for row in _llm_rows(db, tenant_id):
            registry_id = ai_id_map.map_llm(row.model_code)
            if registry_id is None:
                ai_id_map.log_unmapped(kind, row.provider_name, row.model_code)
                continue
            found.append((row.provider_order, row.sort_order, {"id": registry_id, "label": row.display_name, "provider": row.provider_name}))
    else:
        mapper = ai_id_map.map_stt if kind == "stt" else ai_id_map.map_tts
        entries = []
        for row in _speech_rows(db, tenant_id, kind):
            registry_id = mapper(row.provider_name, row.model_code)
            if registry_id is None:
                ai_id_map.log_unmapped(kind, row.provider_name, row.model_code)
                continue
            entries.append((row, registry_id))
        per_provider: dict[str, int] = {}
        for row, _ in entries:
            per_provider[row.provider_name] = per_provider.get(row.provider_name, 0) + 1
        found = []
        for row, registry_id in entries:
            alone = per_provider[row.provider_name] == 1 or ai_id_map.is_placeholder(row.model_code)
            label = row.provider_name if alone else f"{row.provider_name}, {row.display_name}"
            found.append((row.provider_order, row.sort_order, {"id": registry_id, "label": label, "provider": row.provider_name}))

    found.sort(key=lambda item: (item[0], item[1], item[2]["label"].lower()))
    seen: set[str] = set()
    options = []
    for _, _, option in found:
        if option["id"] not in seen:
            seen.add(option["id"])
            options.append(option)
    return options


# ---------------------------------------------------------------- the saved choice


def _saved(db: Session, tenant_id: uuid.UUID) -> dict[str, TenantAiDefault]:
    rows = db.scalars(select(TenantAiDefault).where(TenantAiDefault.tenant_id == tenant_id)).all()
    return {row.kind: row for row in rows}


def agent_limits(db: Session, tenant_id: uuid.UUID) -> dict:
    """What the Super Admin allowed this company, and how many agents it has. Display only: this application does not enforce it."""
    row = db.execute(select(t.sa_tenant_agent_config).where(t.sa_tenant_agent_config.c.tenant_id == tenant_id)).first()
    return {
        "max_agents": row.max_agents if row else None,
        "max_versions_per_agent": row.max_versions_per_agent if row else None,
        "agents_used": _count_agents(db, tenant_id),
    }


def _count_agents(db: Session, tenant_id: uuid.UUID) -> int:
    return db.scalar(select(sa.func.count()).select_from(Agent).where(Agent.tenant_id == tenant_id, Agent.deleted_at.is_(None))) or 0


def get_preferences(db: Session, tenant_id: uuid.UUID) -> dict:
    saved = _saved(db, tenant_id)
    out: dict = {}
    for kind in AI_KINDS:
        options = list_options(db, tenant_id, kind)
        ids = {o["id"] for o in options}
        row = saved.get(kind)
        primary = row.primary_ref if row else None
        fallback = row.fallback_ref if row else None
        out[kind] = {
            "options": options,
            "primary": primary,
            "fallback": fallback,
            "primary_unavailable": primary is not None and primary not in ids,
            "fallback_unavailable": fallback is not None and fallback not in ids,
        }
    out["limits"] = agent_limits(db, tenant_id)
    return out


def save_choice(db: Session, tenant_id: uuid.UUID, user_id: uuid.UUID, kind: str, primary: str, fallback: str | None) -> None:
    """Keep the Admin's choice. The server re-reads what the company may use and refuses anything else (422)."""
    if kind not in AI_KINDS:
        raise HTTPException(status_code=422, detail="Unknown kind.")
    fallback = fallback or None
    ids = {o["id"] for o in list_options(db, tenant_id, kind)}
    if primary not in ids:
        raise HTTPException(status_code=422, detail="That primary option is not allocated to your organization.")
    if fallback is not None and fallback not in ids:
        raise HTTPException(status_code=422, detail="That fallback option is not allocated to your organization.")
    if fallback is not None and fallback == primary:
        raise HTTPException(status_code=422, detail="The fallback must differ from the primary.")

    row = _saved(db, tenant_id).get(kind)
    before = (row.primary_ref, row.fallback_ref) if row else (None, None)
    if row is None:
        row = TenantAiDefault(tenant_id=tenant_id, kind=kind, primary_ref=primary, fallback_ref=fallback, updated_by_user_id=user_id)
        db.add(row)
    else:
        row.primary_ref, row.fallback_ref, row.updated_by_user_id = primary, fallback, user_id
    db.commit()
    audit_logger.info(
        "ai default changed tenant=%s user=%s kind=%s from=%s to=%s", tenant_id, user_id, kind, before, (primary, fallback)
    )


# ---------------------------------------------------------------- new agents start with the saved choice


def fill_agent_defaults(db: Session, tenant_id: uuid.UUID, data: dict) -> None:
    """Fill the model fields of a NEW agent that the caller left empty, from the company's saved defaults.

    A value the caller sent always wins. A saved default that is no longer allocated is skipped, never applied. The fallback
    is skipped when it would equal the primary. Existing agents are not touched: this is only called on create."""
    saved = _saved(db, tenant_id)
    for kind, (primary_field, fallback_field) in _AGENT_FIELDS.items():
        row = saved.get(kind)
        if row is None:
            continue
        needs_primary = not data.get(primary_field)
        needs_fallback = not data.get(fallback_field)
        if not (needs_primary or needs_fallback):
            continue
        ids = {o["id"] for o in list_options(db, tenant_id, kind)}
        if needs_primary and row.primary_ref in ids:
            data[primary_field] = row.primary_ref
        if needs_fallback and row.fallback_ref and row.fallback_ref in ids and row.fallback_ref != data.get(primary_field):
            data[fallback_field] = row.fallback_ref
