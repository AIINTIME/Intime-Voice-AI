"""Recycle Bin (Settings > Recycle Bin): does deleting an agent, a telephony number, a tool, a knowledge base or a
contact go to the company's own recycle bin at all, or happen for good right away? One value per company per kind,
default on.

Not the same thing as app/services/retention.py's tools_consent/kb_consent: those decide, once a company empties ITS
OWN recycle bin, whether the platform's Super Admin keeps a hidden copy for a possible restore. This module sits
upstream of that and is never consulted by it — a tool or knowledge base deleted here still goes through the exact
same purge code (and the same retention.keep_after_purge check) that "delete permanently" always has.

Turning a kind OFF deletes, right away, every item currently sitting in that kind's recycle bin — the same
confirm-with-counts, destructive-uncheck shape as Retention's own "uncheck" (app/services/retention.py::set_retention),
not a silent no-op. It needs `confirm=True` whenever there is something to delete (the screen shows the numbers
first, RecycleBinConfirmRequired carries them). Turning a kind back ON only protects deletes made after that point —
it is not retroactive, and nothing purged when the kind was turned off comes back.

If the `recycle_bin_settings` table is missing (migration not applied), every kind reads as on: same rule as
retention.py's own "never delete on a guess" — a missing table must never turn an ordinary delete into an instant,
unrecoverable one."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.contact import Contact
from app.models.knowledge import KnowledgeBase
from app.models.phone_number import PhoneNumber
from app.models.recycle_bin import RecycleBinSettings
from app.models.tool import Tool
from app.models.user import User
from app.services import audit

logger = logging.getLogger("recycle_bin")


class RecycleBinStorageMissing(Exception):
    """The `recycle_bin_settings` table is not in the database yet: migration e2a7c4f9b315 is not applied."""


class RecycleBinConfirmRequired(Exception):
    """Turning one or more kinds off would purge items still in their recycle bin, and the caller has not confirmed.
    Carries the per-kind counts (only kinds that are actually turning off with something to lose)."""

    def __init__(self, counts: dict[str, int]):
        super().__init__("Confirm to delete the recycle bin's contents for these kinds for good.")
        self.counts = counts


KIND_AGENT = "agent"
KIND_TELEPHONY = "telephony"
KIND_TOOLS = "tools"
KIND_KB = "kb"
KIND_CONTACT = "contact"
KINDS = (KIND_AGENT, KIND_TELEPHONY, KIND_TOOLS, KIND_KB, KIND_CONTACT)

_VALUE_COL = {kind: f"{kind}_enabled" for kind in KINDS}
_DATE_COL = {kind: f"{kind}_updated_at" for kind in KINDS}


@dataclass(frozen=True)
class RecycleBinChoice:
    values: dict[str, bool]  # kind -> on/off, always present for every kind
    updated_at: dict[str, datetime | None]

    def on(self, kind: str) -> bool:
        return self.values[kind]

    def when(self, kind: str) -> datetime | None:
        return self.updated_at[kind]


def _row(db: Session, tenant_id: uuid.UUID) -> RecycleBinSettings | None:
    """None means: the table exists, there is just no row yet for this tenant (every kind reads as on). Raises
    RecycleBinStorageMissing while the migration is not applied — the caller decides what to do about that."""
    try:
        return db.get(RecycleBinSettings, tenant_id)
    except (ProgrammingError, OperationalError) as exc:
        db.rollback()  # the failed statement aborted the transaction
        logger.warning("RECYCLE_BIN_STORAGE_MISSING the recycle_bin_settings table is not in the database: run `alembic upgrade head`")
        raise RecycleBinStorageMissing() from exc


def _on(row: RecycleBinSettings | None, kind: str) -> bool:
    return (getattr(row, _VALUE_COL[kind]) is not False) if row else True


def get_settings(db: Session, tenant_id: uuid.UUID) -> RecycleBinChoice:
    """Raises RecycleBinStorageMissing while the migration is not applied."""
    row = _row(db, tenant_id)
    values = {kind: _on(row, kind) for kind in KINDS}
    updated_at = {kind: (getattr(row, _DATE_COL[kind]) if row else None) for kind in KINDS}
    return RecycleBinChoice(values, updated_at)


def enabled(db: Session, tenant_id: uuid.UUID, kind: str) -> bool:
    """True (the default) unless the company explicitly turned this kind's recycle bin off. Never raises — every
    delete route across five entities calls this, and a missing table (migration not applied) or any other read
    failure must never turn an ordinary delete into an instant, unrecoverable one."""
    try:
        row = _row(db, tenant_id)
    except RecycleBinStorageMissing:
        return True
    return _on(row, kind)


def _bin_items(db: Session, tenant_id: uuid.UUID, kind: str, before: datetime | None = None) -> list:
    """Every item of this company currently sitting in this kind's own recycle bin (soft-deleted, not yet purged).

    `before`: only items deleted earlier than this (used by the auto-purge sweep below, to touch only what has
    aged past the configured window — every other caller leaves it out and gets every item in the bin, same as
    always)."""
    if kind == KIND_AGENT:
        model, extra = Agent, ()
    elif kind == KIND_TELEPHONY:
        model, extra = PhoneNumber, ()
    elif kind == KIND_TOOLS:
        model, extra = Tool, (Tool.removed_at.is_(None),)
    elif kind == KIND_KB:
        model, extra = KnowledgeBase, (KnowledgeBase.purged_at.is_(None),)
    else:
        model, extra = Contact, ()
    stmt = select(model).where(model.tenant_id == tenant_id, model.deleted_at.is_not(None), *extra)
    if before is not None:
        stmt = stmt.where(model.deleted_at < before)
    return list(db.scalars(stmt).all())


def count_in_bin(db: Session, tenant_id: uuid.UUID, kind: str) -> int:
    """How many items of this company are currently in this kind's recycle bin — what turning the kind off would
    delete for good. Shown to the Admin before the confirm."""
    return len(_bin_items(db, tenant_id, kind))


async def _purge_one(db: Session, tenant_id: uuid.UUID, actor: User | None, kind: str, item) -> None:
    """Deletes one item for good — the exact same code each kind's own "delete permanently" route uses, so an item
    purged this way is indistinguishable afterwards from one purged by hand. May raise retention.RetentionDeleteFailed
    (a knowledge base whose search vectors could not be deleted): the caller decides what that means."""
    if kind == KIND_AGENT:
        from app.services import agent_purge

        name, key = item.name, item.id
        counts = await agent_purge.purge_agent(db, item)
        audit.record(db, "agent.purged", user=actor, tenant_id=tenant_id, entity_type="agent", entity_id=key, details={"name": name, **counts})
    elif kind == KIND_TELEPHONY:
        from app.services.livekit_inbound import unregister_outbound_number

        number, provider, key = item.number, item.provider, item.id
        audit.record(db, "phone_number.purged", user=actor, tenant_id=tenant_id, entity_type="phone_number", entity_id=key, details={"number": number, "provider": provider})
        db.delete(item)
        db.flush()
        if provider:
            try:
                await unregister_outbound_number(provider, number)
            except Exception:
                logger.exception("RECYCLE_BIN_UNREGISTER_FAILED number=%s", number)  # the row is already gone; never blocks the purge
    elif kind == KIND_TOOLS:
        from app.services import retention

        kept = retention.keep_after_purge(db, tenant_id, retention.KIND_TOOLS)
        name, key = item.name, item.id
        if kept:
            item.removed_at = datetime.now(timezone.utc)
        else:
            retention.delete_tool_for_good(db, item)
        audit.record(db, "tool.removed", user=actor, tenant_id=tenant_id, entity_type="tool", entity_id=key, details={"name": name, "keptForSuperAdmin": kept, "destroyed": not kept})
    elif kind == KIND_KB:
        from app.services import retention

        kept = retention.keep_after_purge(db, tenant_id, retention.KIND_KB)
        name, key = item.name, item.id
        if kept:
            item.purged_at = datetime.now(timezone.utc)
            from app.kbcache import admin as kb_cache

            kb_cache.bump(db, item.id)  # search cache: kept for the Super Admin, but gone for the company
        else:
            retention.delete_knowledge_base_for_good(db, item, tenant_id)  # may raise RetentionDeleteFailed
        audit.record(db, "knowledge.purged", user=actor, tenant_id=tenant_id, entity_type="knowledge_base", entity_id=key, details={"name": name, "keptForSuperAdmin": kept, "destroyed": not kept})
    else:
        from app.services import contact_purge

        contact_purge.purge_contact_with_trail(db, tenant_id, item, actor)


async def _purge_all_in_bin(db: Session, tenant_id: uuid.UUID, actor: User | None, kind: str) -> int:
    """Deletes every item currently in this kind's recycle bin, for good. One at a time, committing as it goes (same
    granularity, same reasoning, as retention.py's own uncheck): an item is gone only once its own cleanup (a
    knowledge base's search vectors, the carrier's LiveKit trunk) is gone too. If one item's purge raises partway
    through, everything purged before it stays purged; the rest stay in the bin for the Admin to retry."""
    items = _bin_items(db, tenant_id, kind)
    done = 0
    for item in items:
        await _purge_one(db, tenant_id, actor, kind, item)
        db.commit()
        done += 1
    return done


async def sweep_expired_kb(now: datetime | None = None) -> dict[uuid.UUID, int]:
    """Scheduled sweep (app/tasks.py, app/celery_app.py): every tenant's own Knowledge Base recycle-bin items older
    than `settings.kb_recycle_bin_auto_purge_days`, purged through the exact same `_purge_one` a human's own Purge
    click uses (same retention.keep_after_purge check, same Pinecone-vectors-then-S3-then-row order).

    Why this exists: nothing before this ever emptied a recycle bin on its own — an item sat there, Pinecone
    vectors and S3 files untouched, until a human clicked Purge or turned the kind off. `KB_RECYCLE_BIN_AUTO_PURGE_DAYS=0`
    (the default) keeps that exact old behaviour; a positive value starts a real clock on how long a deleted
    Knowledge Base's data can sit around.

    Every tenant gets its own short DB session and its own try/except: one tenant's failure (or one item's — a
    knowledge base whose Pinecone delete fails stays in the bin, same as a failed manual purge, and is retried by
    the next sweep) never stops the rest of the run. Returns {tenant_id: purged_count} for tenants that had
    something to purge, for the task's own log line."""
    from app.config import settings
    from app.database import SessionLocal
    from app.models.tenant import Tenant

    days = settings.kb_recycle_bin_auto_purge_days
    if days <= 0:
        return {}
    cutoff = (now or datetime.now(timezone.utc)) - timedelta(days=days)

    db = SessionLocal()
    try:
        tenant_ids = list(db.scalars(select(Tenant.id)).all())
    finally:
        db.close()

    purged: dict[uuid.UUID, int] = {}
    for tenant_id in tenant_ids:
        db = SessionLocal()
        try:
            items = _bin_items(db, tenant_id, KIND_KB, before=cutoff)
            done = 0
            for item in items:
                try:
                    await _purge_one(db, tenant_id, None, KIND_KB, item)
                    db.commit()
                    done += 1
                except Exception:
                    db.rollback()
                    logger.exception("RECYCLE_BIN_AUTO_PURGE_ITEM_FAILED tenant=%s kb=%s", tenant_id, item.id)
            if done:
                purged[tenant_id] = done
        except Exception:
            logger.exception("RECYCLE_BIN_AUTO_PURGE_TENANT_FAILED tenant=%s", tenant_id)
        finally:
            db.close()
    return purged


async def set_all(
    db: Session,
    actor: User,
    tenant_id: uuid.UUID,
    wanted: dict[str, bool],
    confirm: bool = False,
    now: datetime | None = None,
) -> tuple[RecycleBinChoice, dict[str, int]]:
    """Saves the company's choice for all five kinds in one go. Raises RecycleBinConfirmRequired (nothing changed,
    nothing purged) when turning a kind off would purge items still in its recycle bin and `confirm` is false —
    the caller shows the counts first. Purges first, saves second: if a purge fails partway through (see
    _purge_all_in_bin) the kinds already fully purged still get turned off and saved; a kind whose purge raised is
    left exactly as it was (still on), so the Admin can fix the problem and try again. Turning a kind back on later
    only protects future deletes — it is never retroactive. Raises RecycleBinStorageMissing while the migration is
    not applied."""
    row = _row(db, tenant_id)
    current = {kind: _on(row, kind) for kind in KINDS}
    turning_off = [kind for kind in KINDS if current[kind] and not wanted.get(kind, current[kind])]
    counts = {kind: count_in_bin(db, tenant_id, kind) for kind in turning_off}
    to_confirm = {kind: count for kind, count in counts.items() if count}
    if to_confirm and not confirm:
        raise RecycleBinConfirmRequired(to_confirm)

    purged: dict[str, int] = {}
    for kind in turning_off:
        if counts.get(kind):
            purged[kind] = await _purge_all_in_bin(db, tenant_id, actor, kind)

    if row is None:
        row = RecycleBinSettings(tenant_id=tenant_id)
        db.add(row)
        db.flush()
    now = now or datetime.now(timezone.utc)
    changed = [kind for kind in KINDS if wanted.get(kind, current[kind]) != current[kind]]
    for kind in changed:
        setattr(row, _VALUE_COL[kind], wanted[kind])
        setattr(row, _DATE_COL[kind], now)
    if changed:
        audit.record(
            db,
            "recycle_bin.changed",
            tenant_id=tenant_id,
            user=actor,
            entity_type="company",
            entity_id=tenant_id,
            details={"changed": {kind: {"from": current[kind], "to": wanted[kind]} for kind in changed}, "purged": purged},
        )
    db.commit()
    return get_settings(db, tenant_id), purged
