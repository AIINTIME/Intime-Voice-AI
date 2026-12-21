"""Retention: may the Super Admin application restore this company's tools and knowledge bases after the company has deleted them
from its recycle bin? (Settings > Personalization > Retention card.) One value per company, for tools and for knowledge bases.

Where the choice lives: the four `tools_consent`, `kb_consent`, `tools_consent_updated_at`, `kb_consent_updated_at` columns of the
`consents` table (app/models/user.py::Consent). They are NULL on every agreement row and are only written, by UPDATE, here. They
never touch `action`, `version` or the row order, so the agreement checks in app/services/consent.py are unaffected.

  * Saving writes the value onto the newest consent row of EVERY Admin of the company, so removing one Admin never loses it.
  * Reading takes, per box, the row with the newest `*_updated_at`. Nothing set (NULL) means off.
  * A box's date is the moment its value last CHANGED. Saving the same value again keeps the old date.

What a purge does (recycle bin > delete): the application reads the company's box first.
  * on  -> the row is kept, as before (`tools.removed_at`, `knowledge_bases.purged_at`).
  * off -> the row is deleted for real (a knowledge base also loses its documents, search vectors and files).
  If the `consents` table is missing (migration not applied) the row is kept: never delete on a guess.

The rule the Super Admin application applies: an item is restorable when its box is on AND its `removed_at` / `purged_at` is on or
after that box's `*_updated_at`. Items purged before the box was last turned on are not restorable.

Consent. Turning a box ON (off or never set, to on) needs a consent: the organisation name, the person's designation, the tick "I agree
and give consent on behalf of the organisation", and the version of the wording the person saw (RETENTION_CONSENT_VERSION). Without
it the save is refused and nothing changes. The proof (who, which wording, from where, when) is stored per box in
`tools_consent_proof` / `kb_consent_proof`, written by UPDATE with the flag, on the same rows. After an uncheck the proof says who
withdrew, when and how many items were deleted. It is the LATEST proof only: the full history is in the application audit log
(app/services/audit.py): one `retention.changed` row per save and one `retention.item_deleted` row per item destroyed.

Turning a box from on to off deletes every item of that company that was purged and is still held. It needs `confirm=True`
whenever there is something to delete (the screen shows the number first). Items still in the company's own recycle bin are not touched.

SECURITY: nothing here returns another company's data. Every query names the tenant."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument
from app.models.tool import Tool
from app.models.user import RETENTION_CONSENT_VERSION, ROLE_ADMIN, Consent, User
from app.services import audit

logger = logging.getLogger("retention")

KIND_TOOLS = "tools"
KIND_KB = "kb"
KINDS = (KIND_TOOLS, KIND_KB)
_VALUE = {KIND_TOOLS: "tools_consent", KIND_KB: "kb_consent"}
_DATE = {KIND_TOOLS: "tools_consent_updated_at", KIND_KB: "kb_consent_updated_at"}
_PROOF = {KIND_TOOLS: "tools_consent_proof", KIND_KB: "kb_consent_proof"}


class RetentionStorageMissing(Exception):
    """The `consents` table (or its retention columns) is not in the database yet: migration b2c8e4a1d935 is not applied."""


class RetentionNoAgreementRecord(Exception):
    """No Admin of the company has a consent row to hold the value. Cannot happen for an Admin who got past the agreement."""


class RetentionConfirmRequired(Exception):
    """Unchecking would delete purged items for good, and the caller has not confirmed. Carries the numbers for the warning."""

    def __init__(self, tools_to_delete: int, kb_to_delete: int):
        super().__init__("Confirm to delete the purged items for good.")
        self.tools_to_delete = tools_to_delete
        self.kb_to_delete = kb_to_delete


class RetentionConsentRequired(Exception):
    """A box is being turned on without a valid consent (missing, not agreed, fields empty, or given on an older wording)."""

    def __init__(self, kinds: list[str], reason: str):
        super().__init__(reason)
        self.kinds = kinds
        self.reason = reason


@dataclass(frozen=True)
class ConsentEvidence:
    """What the person gave in the consent form, plus where it came from (taken from the request, never from the body)."""

    organisation_name: str
    designation: str
    agree: bool
    version: str
    ip: str | None = None
    user_agent: str | None = None


class RetentionDeleteFailed(Exception):
    """A search-service (Pinecone) delete failed. The knowledge base row is kept, so nothing is orphaned. Safe to retry."""


@dataclass(frozen=True)
class Retention:
    tools: bool | None  # None = never set = off
    kb: bool | None
    tools_updated_at: datetime | None
    kb_updated_at: datetime | None
    tools_proof: dict | None = None
    kb_proof: dict | None = None

    def on(self, kind: str) -> bool:
        return (self.tools if kind == KIND_TOOLS else self.kb) is True

    def value(self, kind: str) -> bool | None:
        return self.tools if kind == KIND_TOOLS else self.kb

    def updated_at(self, kind: str) -> datetime | None:
        return self.tools_updated_at if kind == KIND_TOOLS else self.kb_updated_at

    def proof(self, kind: str) -> dict | None:
        return self.tools_proof if kind == KIND_TOOLS else self.kb_proof


@dataclass(frozen=True)
class SaveResult:
    retention: Retention
    deleted_tools: int
    deleted_kb: int


def _current(db: Session, tenant_id: uuid.UUID, kind: str) -> tuple[bool | None, datetime | None, dict | None]:
    value, at, proof = getattr(Consent, _VALUE[kind]), getattr(Consent, _DATE[kind]), getattr(Consent, _PROOF[kind])
    row = db.execute(
        select(value, at, proof).where(Consent.tenant_id == tenant_id, at.is_not(None)).order_by(at.desc(), Consent.created_at.desc()).limit(1)
    ).first()
    return (row[0], row[1], row[2]) if row else (None, None, None)


def get_retention(db: Session, tenant_id: uuid.UUID) -> Retention:
    """The company's current choice. Raises RetentionStorageMissing while the migration is not applied."""
    try:
        tools, tools_at, tools_proof = _current(db, tenant_id, KIND_TOOLS)
        kb, kb_at, kb_proof = _current(db, tenant_id, KIND_KB)
    except (ProgrammingError, OperationalError) as exc:
        db.rollback()  # the failed statement aborted the transaction
        logger.warning("RETENTION_STORAGE_MISSING the consents retention columns are not in the database: run `alembic upgrade head`")
        raise RetentionStorageMissing() from exc
    return Retention(tools, kb, tools_at, kb_at, tools_proof, kb_proof)


def keep_after_purge(db: Session, tenant_id: uuid.UUID, kind: str) -> bool:
    """True when a purge must KEEP the row for the Super Admin (the company's box is on); False when it must delete it for real."""
    try:
        return get_retention(db, tenant_id).on(kind)
    except RetentionStorageMissing:
        return True


def count_purged(db: Session, tenant_id: uuid.UUID, kind: str) -> int:
    """How many items of this company were purged from its recycle bin and are still held in the database."""
    if kind == KIND_TOOLS:
        stmt = select(func.count()).select_from(Tool).where(Tool.tenant_id == tenant_id, Tool.removed_at.is_not(None))
    else:
        stmt = select(func.count()).select_from(KnowledgeBase).where(KnowledgeBase.tenant_id == tenant_id, KnowledgeBase.purged_at.is_not(None))
    return int(db.scalar(stmt) or 0)


def delete_tool_for_good(db: Session, tool: Tool) -> None:
    """Caller commits."""
    db.delete(tool)


def delete_knowledge_base_for_good(db: Session, collection: KnowledgeBase, tenant_id: uuid.UUID) -> None:
    """The knowledge base, its documents, its agent links, its search vectors and its stored files. Caller commits.

    The vectors go first and a failure stops everything (RetentionDeleteFailed, rows untouched), so a deleted knowledge base can never
    leave searchable data behind. A stored file that cannot be removed is logged and skipped, as in the document delete route."""
    from app.routers.knowledge import _chunk_id_prefix  # one definition of the chunk id, shared with upload and document delete
    from app.services import storage, vector_store

    documents = db.scalars(select(KnowledgeDocument).where(KnowledgeDocument.collection_id == collection.id, KnowledgeDocument.tenant_id == tenant_id)).all()
    for document in documents:
        try:
            vector_store.delete_by_prefix(_chunk_id_prefix(document.id), namespace=str(collection.id), tenant_id=tenant_id)
        except Exception as exc:
            logger.exception("RETENTION_VECTOR_DELETE_FAILED document=%s", document.id)
            raise RetentionDeleteFailed("The search service could not delete this knowledge base's data. Nothing was deleted. Try again.") from exc
    for document in documents:
        storage.delete_kb_document(document.storage_url, tenant_id=tenant_id)
        db.delete(document)
    for link in db.scalars(select(AgentKnowledgeBase).where(AgentKnowledgeBase.collection_id == collection.id)).all():
        db.delete(link)
    db.flush()
    db.delete(collection)


def _delete_all_purged(db: Session, tenant_id: uuid.UUID, kind: str, actor: User | None = None) -> int:
    """Deletes every purged item of the kind for good. Each item gets its own audit row (retention.item_deleted) in the same
    commit as its delete: the log can say exactly what was destroyed, by whom and when."""
    if kind == KIND_TOOLS:
        tools = db.scalars(select(Tool).where(Tool.tenant_id == tenant_id, Tool.removed_at.is_not(None))).all()
        for tool in tools:
            delete_tool_for_good(db, tool)
            audit.record(db, "retention.item_deleted", tenant_id=tenant_id, user=actor, entity_type="tool", entity_id=tool.id, details={"kind": kind, "name": tool.name})
        db.commit()
        return len(tools)
    collections = db.scalars(select(KnowledgeBase).where(KnowledgeBase.tenant_id == tenant_id, KnowledgeBase.purged_at.is_not(None))).all()
    done = 0
    for collection in collections:
        name = collection.name
        delete_knowledge_base_for_good(db, collection, tenant_id)
        audit.record(db, "retention.item_deleted", tenant_id=tenant_id, user=actor, entity_type="knowledge_base", entity_id=collection.id, details={"kind": kind, "name": name})
        db.commit()  # one at a time: a row is gone only when its vectors are gone
        done += 1
    return done


def _admin_rows(db: Session, tenant_id: uuid.UUID) -> list[Consent]:
    """The newest consent row of every Admin of the company (the rows that hold the retention values)."""
    admin_ids = db.scalars(select(User.id).where(User.tenant_id == tenant_id, User.role == ROLE_ADMIN)).all()
    rows: list[Consent] = []
    for admin_id in admin_ids:
        row = db.scalar(select(Consent).where(Consent.user_id == admin_id, Consent.tenant_id == tenant_id).order_by(Consent.created_at.desc()).limit(1))
        if row is not None:
            rows.append(row)
    return rows


def _audit(event: str, **fields) -> None:
    """The log line. The audit table row (app/services/audit.py) is written by set_retention itself, in the same transaction."""
    logger.info("%s %s", event, " ".join(f"{key}={value}" for key, value in fields.items()))


def _check_consent(consent: ConsentEvidence | None, kinds: list[str]) -> None:
    if consent is None:
        raise RetentionConsentRequired(kinds, "Consent is required to turn retention on.")
    if not consent.agree:
        raise RetentionConsentRequired(kinds, "Tick the box to agree before turning retention on.")
    if len(consent.organisation_name.strip()) < 2 or len(consent.designation.strip()) < 2:
        raise RetentionConsentRequired(kinds, "Enter the organisation name and your designation.")
    if consent.version != RETENTION_CONSENT_VERSION:
        raise RetentionConsentRequired(kinds, "The consent wording has changed. Reload the page and read it again.")


def set_retention(
    db: Session,
    actor: User,
    tenant_id: uuid.UUID,
    tools: bool,
    kb: bool,
    confirm: bool = False,
    now: datetime | None = None,
    consent: ConsentEvidence | None = None,
) -> SaveResult:
    """Saves the company's choice. Raises RetentionConsentRequired (nothing changed) when a box is turned on without a valid consent, and
    RetentionConfirmRequired (nothing changed) when unchecking a box would delete purged items and `confirm` is false. Deletes first,
    saves second: if a delete fails the box stays on and the Admin can try again."""
    current = get_retention(db, tenant_id)
    wanted = {KIND_TOOLS: tools, KIND_KB: kb}
    turning_on = [kind for kind in KINDS if current.value(kind) is not True and wanted[kind] is True]
    if turning_on:
        _check_consent(consent, turning_on)
    turning_off = [kind for kind in KINDS if current.value(kind) is True and wanted[kind] is False]
    counts = {kind: count_purged(db, tenant_id, kind) for kind in turning_off}
    if any(counts.values()) and not confirm:
        raise RetentionConfirmRequired(counts.get(KIND_TOOLS, 0), counts.get(KIND_KB, 0))
    rows = _admin_rows(db, tenant_id)
    if not rows:
        raise RetentionNoAgreementRecord()

    deleted = {kind: (_delete_all_purged(db, tenant_id, kind, actor) if counts.get(kind) else 0) for kind in turning_off}

    now = now or datetime.now(timezone.utc)
    for kind in KINDS:
        changed = current.value(kind) != wanted[kind]  # never set (None) -> False counts as a change: it is the first explicit choice
        stamp = now if changed or current.updated_at(kind) is None else current.updated_at(kind)
        proof = current.proof(kind)  # unchanged boxes keep the proof they have
        if kind in turning_on:
            proof = {
                "state": "granted", "at": now.isoformat(), "email": actor.email, "userId": str(actor.id),
                "organisationName": consent.organisation_name.strip(), "designation": consent.designation.strip(),
                "version": consent.version, "ip": consent.ip, "userAgent": consent.user_agent,
            }
        elif kind in turning_off:
            proof = {"state": "revoked", "at": now.isoformat(), "email": actor.email, "userId": str(actor.id), "itemsDeleted": deleted.get(kind, 0)}
        for row in rows:
            setattr(row, _VALUE[kind], wanted[kind])
            setattr(row, _DATE[kind], stamp)
            setattr(row, _PROOF[kind], proof)
    # The audit row is added last, so the company's chain lock is held for the shortest time, and it commits with the change.
    audit.record(
        db, "retention.changed", tenant_id=tenant_id, user=actor, entity_type="company", entity_id=tenant_id,
        details={
            "tools": {"from": current.tools, "to": wanted[KIND_TOOLS]},
            "knowledgeBase": {"from": current.kb, "to": wanted[KIND_KB]},
            "turnedOn": turning_on,
            "turnedOff": turning_off,
            "consentVersion": consent.version if turning_on and consent else None,
            "organisationName": consent.organisation_name.strip() if turning_on and consent else None,
            "designation": consent.designation.strip() if turning_on and consent else None,
            "deletedTools": deleted.get(KIND_TOOLS, 0),
            "deletedKnowledgeBases": deleted.get(KIND_KB, 0),
        },
    )
    db.commit()

    after = get_retention(db, tenant_id)
    _audit(
        "RETENTION_CHANGED",
        tenant=tenant_id, by=actor.id, tools=f"{current.tools}->{after.tools}", kb=f"{current.kb}->{after.kb}",
        consent_version=consent.version if turning_on else None, deleted_tools=deleted.get(KIND_TOOLS, 0), deleted_kb=deleted.get(KIND_KB, 0),
    )
    return SaveResult(after, deleted.get(KIND_TOOLS, 0), deleted.get(KIND_KB, 0))
