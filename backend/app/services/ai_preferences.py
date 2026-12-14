"""Settings > Model & AI Preferences: what a company may use. Read only.

What a company may use comes from the Super Admin's tables (app/models/sa_registry.py), read only. A company may use:
  LLM  a model when: the company's allocation of the model is on, AND its allocation of the model's provider is on, AND the
       model and the provider are active, AND the model is not deprecated, AND the allocation's period (if any) covers now.
  STT / TTS  a model under the same rules (no period). A provider that has one usable model shows by its name. A provider
       that has several shows each model ("Cartesia, ink-whisper").
Nothing is stored or cached here. Every call reads the Super Admin's tables, so an allocation the Super Admin adds, changes or
withdraws shows on the next request.

These tables are not ORM models, so the tenant guard does not filter them: every query here filters `tenant_id` itself.
Nothing here selects a key, credential or balance column."""

import logging
import uuid
from datetime import datetime, timezone

import sqlalchemy as sa
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models import sa_registry as t
from app.services import ai_id_map

logger = logging.getLogger("ai_preferences")

AI_KINDS = ("llm", "stt", "tts")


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
    """The options this company may use for `kind`: [{"id", "label", "provider"}], in the Super Admin's order. A model with no
    entry in ai_id_map.py is still listed (the page is display only, so a new Super Admin model must show at once). It gets a
    stable id "<provider>:<model_code>" and is logged, so a developer knows an agent cannot run it until it is mapped."""
    if kind == "llm":
        found = []
        for row in _llm_rows(db, tenant_id):
            registry_id = ai_id_map.map_llm(row.model_code)
            if registry_id is None:
                ai_id_map.log_unmapped(kind, row.provider_name, row.model_code)
                registry_id = ai_id_map.fallback_id(row.provider_name, row.model_code)
            found.append((row.provider_order, row.sort_order, {"id": registry_id, "label": row.display_name, "provider": row.provider_name}))
    else:
        mapper = ai_id_map.map_stt if kind == "stt" else ai_id_map.map_tts
        entries = []
        for row in _speech_rows(db, tenant_id, kind):
            registry_id = mapper(row.provider_name, row.model_code)
            if registry_id is None:
                ai_id_map.log_unmapped(kind, row.provider_name, row.model_code)
                registry_id = ai_id_map.fallback_id(row.provider_name, row.model_code)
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


def agent_limits(db: Session, tenant_id: uuid.UUID) -> dict:
    """What the Super Admin allowed this company, and how many agents it has, as the model preferences page shows it (None: no row, so no
    number is stated here). The limits are enforced by app/services/agent_limits.py (no row there means the defaults, 10 and 5)."""
    row = db.execute(select(t.sa_tenant_agent_config).where(t.sa_tenant_agent_config.c.tenant_id == tenant_id)).first()
    return {
        "max_agents": row.max_agents if row else None,
        "max_versions_per_agent": row.max_versions_per_agent if row else None,
        "agents_used": _count_agents(db, tenant_id),
    }


def _count_agents(db: Session, tenant_id: uuid.UUID) -> int:
    return db.scalar(select(sa.func.count()).select_from(Agent).where(Agent.tenant_id == tenant_id, Agent.deleted_at.is_(None))) or 0


def get_preferences(db: Session, tenant_id: uuid.UUID) -> dict:
    out: dict = {kind: {"options": list_options(db, tenant_id, kind)} for kind in AI_KINDS}
    out["limits"] = agent_limits(db, tenant_id)
    return out
