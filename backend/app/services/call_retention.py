"""Data retention for calls: removes what WE hold once a company's retention days have passed.

The days come from `sa_tenant_data_retention.retention_days` (set by the Super Admin; no row = 90, DEFAULT_DAYS). A call is due when it
ended (or, if it never recorded an end, started) more than that many days ago. For a due call:

  * `calls.transcript` (our database) becomes the text `deleted_under<days>days_rule` (app/services/retention_marker.py), for every
    company.
  * A recording with `recording_storage = 'platform'` (our S3 bucket) is deleted, then `calls.recording_url` becomes the same text.
  * A recording with `recording_storage = 'custom'` (the company's own bucket) is left alone: it is not ours to delete.
  * `extracted_data`, `evaluation_result`, `session_events` and `lead_reason` (they can quote or summarise the conversation) become the
    same text, each only while it still holds a real value. A column that is empty stays empty.
  * Nothing else on the call changes (time, duration, disposition, cost, usage, agent, contact). The decision uses where the data
    sits, never the company's current storage choice.

Run order and safety (the rules the user approved on 2026-12-16):

  * Off by default. `RETENTION_ENABLED=false` does nothing. `RETENTION_DRY_RUN=true` (the default once enabled) only counts and logs.
  * One run at a time: a Postgres advisory lock on a dedicated connection (released by the database if the connection dies). A second
    run that finds it taken skips, it never waits. Safety does not depend on the lock alone: rows are taken with FOR UPDATE SKIP
    LOCKED and every UPDATE re-checks that the row is still pending.
  * Batches of `retention_batch_size`, each committed on its own, at most `retention_max_records_per_run` calls per run, and no new
    batch after the time budget. Whatever is left is picked up by the next run.
  * S3 first, database second. The recordings of a batch go in ONE delete request. Only a key S3 confirmed gets the text in
    `recording_url`; a failed key keeps its pointer and is retried next run. S3 reports an already missing file as deleted, so a run
    killed between the two steps repairs itself on the next run.
  * Nothing is deleted on a guess: a missing or unreadable policy table stops the run before any call is touched.
  * Logs and audit rows carry counts only, never transcript or recording content.

Postgres only for the lock; every other statement also runs on SQLite, which is what the unit tests use.
"""

from __future__ import annotations

import logging
import time
import uuid
from collections import defaultdict
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from sqlalchemy import column, func, literal, or_, select, table, text, tuple_, update
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal, engine
from app.models.call import Call
from app.services import audit, retention_marker, s3_storage

logger = logging.getLogger("call_retention")

DEFAULT_DAYS = 90
MIN_DAYS = 1
LOCK_NAME = "voiceai.retention.cleanup_calls"
# Seconds kept free at the end of the time budget so a batch that has just started can finish before the task's own soft limit.
TIME_MARGIN_S = 15

# The policy table belongs to the Super Admin application (migration i9d5f1a3e702). Read only here, never written.
_policy = table("sa_tenant_data_retention", column("tenant_id"), column("retention_days"))

# "Still holds real data", as SQL text. Kept as plain text (no bind values) so the partial index in the calls_retention_pending_index
# migration has the identical predicate and PostgreSQL can use it.
_JSON_MARK = '"' + retention_marker.PREFIX


def _json_pending(name: str) -> str:
    return f"({name} IS NOT NULL AND CAST({name} AS text) <> 'null' AND substr(CAST({name} AS text), 1, {len(_JSON_MARK)}) <> '{_JSON_MARK}')"


TRANSCRIPT_PENDING_SQL = _json_pending("transcript")
RECORDING_PENDING_SQL = (
    "(recording_storage = 'platform' AND recording_url IS NOT NULL AND recording_url <> '' "
    f"AND substr(recording_url, 1, {len(retention_marker.PREFIX)}) <> '{retention_marker.PREFIX}')"
)
# The columns that can quote or summarise the conversation. The first three hold JSON, lead_reason is plain text.
ANALYSIS_PENDING_SQL_BY_COLUMN = {
    "extracted_data": _json_pending("extracted_data"),
    "evaluation_result": _json_pending("evaluation_result"),
    "session_events": _json_pending("session_events"),
    "lead_reason": (
        f"(lead_reason IS NOT NULL AND lead_reason <> '' AND substr(lead_reason, 1, {len(retention_marker.PREFIX)}) <> '{retention_marker.PREFIX}')"
    ),
}
PENDING_SQL = "(" + " OR ".join([TRANSCRIPT_PENDING_SQL, RECORDING_PENDING_SQL, *ANALYSIS_PENDING_SQL_BY_COLUMN.values()]) + ")"


@dataclass
class TenantCounts:
    days: int
    calls: int = 0
    transcripts: int = 0
    analysis_fields: int = 0  # values cleaned in extracted_data, evaluation_result, session_events and lead_reason
    recordings: int = 0
    recording_failures: int = 0


@dataclass
class RunResult:
    status: str  # disabled | locked | no_policy_table | lock_lost | done | limit_reached | time_limit | dry_run
    dry_run: bool = False
    processed: int = 0
    transcripts: int = 0
    analysis_fields: int = 0
    recordings: int = 0
    recording_failures: int = 0
    remaining: int | None = None
    duration_s: float = 0.0
    tenants: dict[str, TenantCounts] = field(default_factory=dict)

    def as_log(self) -> str:
        return (
            f"status={self.status} dry_run={self.dry_run} calls={self.processed} transcripts={self.transcripts} "
            f"analysis_fields={self.analysis_fields} recordings={self.recordings} recording_failures={self.recording_failures} remaining={self.remaining} "
            f"duration_s={self.duration_s:.1f}"
        )


def _group_filters(db: Session) -> list[tuple[int, object]]:
    """One (days, tenant filter) pair per distinct retention value in the policy table, plus the default group (companies with no row,
    and calls with no company). Grouping by days keeps the cutoff a plain date, so no SQL date arithmetic is needed."""
    stored = sorted({max(MIN_DAYS, int(d)) for d in db.scalars(select(_policy.c.retention_days)).all() if d is not None})
    groups: list[tuple[int, object]] = []
    for days in stored:
        groups.append((days, Call.tenant_id.in_(select(_policy.c.tenant_id).where(_policy.c.retention_days == days))))
    groups.append((DEFAULT_DAYS, or_(Call.tenant_id.is_(None), Call.tenant_id.not_in(select(_policy.c.tenant_id)))))
    return groups


def _due(days: int, tenant_filter, now: datetime) -> list:
    """The conditions for one group: older than its days (started_at is the coarse test that the partial index serves, the
    end-or-start test is the exact one) and still holding real data."""
    cutoff = now - timedelta(days=days)
    return [tenant_filter, Call.started_at < cutoff, func.coalesce(Call.ended_at, Call.started_at) < cutoff, text(PENDING_SQL)]


def _policy_table_exists(db: Session) -> bool:
    try:
        if db.bind.dialect.name == "postgresql":
            return bool(db.scalar(text("SELECT to_regclass('sa_tenant_data_retention') IS NOT NULL")))
        db.execute(select(_policy.c.tenant_id).limit(1))
        return True
    except ProgrammingError:
        db.rollback()
        return False
    except Exception:
        db.rollback()
        # SQLite raises OperationalError for a missing table: the same answer.
        return False


@contextmanager
def _run_lock():
    """Yields True when this run holds the lock, False when another run does. The lock lives on its own connection for the whole run."""
    if engine.dialect.name != "postgresql":
        yield None
        return
    conn = engine.connect().execution_options(isolation_level="AUTOCOMMIT")
    got = False
    try:
        got = bool(conn.execute(text("SELECT pg_try_advisory_lock(hashtext(:n))"), {"n": LOCK_NAME}).scalar())
        yield conn if got else False
    finally:
        try:
            if got:
                conn.execute(text("SELECT pg_advisory_unlock(hashtext(:n))"), {"n": LOCK_NAME})
        except Exception:
            conn.invalidate()  # the server drops a session lock when its connection ends
        finally:
            conn.close()


def _lock_alive(conn) -> bool:
    if conn is None:
        return True
    try:
        conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def _count_due(db: Session, groups, now: datetime) -> dict[str, TenantCounts]:
    """Per company: how many calls are due now, and how many transcripts and our-bucket recordings that is. Read only."""
    out: dict[str, TenantCounts] = {}
    for days, tenant_filter in groups:
        rows = db.execute(
            select(
                Call.tenant_id,
                func.count(),
                func.count().filter(text(TRANSCRIPT_PENDING_SQL)),
                func.count().filter(text(RECORDING_PENDING_SQL)),
                *[func.count().filter(text(sql)) for sql in ANALYSIS_PENDING_SQL_BY_COLUMN.values()],
            )
            .where(*_due(days, tenant_filter, now))
            .group_by(Call.tenant_id)
        ).all()
        for tenant_id, calls, transcripts, recordings, *analysis in rows:
            out[str(tenant_id)] = TenantCounts(days=days, calls=calls, transcripts=transcripts, recordings=recordings, analysis_fields=sum(analysis))
    return out


def _clean_batch(db: Session, rows, result: RunResult) -> None:
    """Cleans one locked batch inside the caller's transaction. S3 first, the database second."""
    to_delete = [
        r.recording_url
        for r, _days in rows
        if r.recording_storage == "platform" and r.recording_url and not retention_marker.is_marker(r.recording_url)
    ]
    done, failed = s3_storage.delete_platform_recordings(to_delete) if to_delete else (set(), {})
    if failed:
        logger.warning("RETENTION_RECORDING_DELETE_FAILED count=%d reasons=%s", len(failed), sorted(set(failed.values())))

    by_days: dict[int, list] = defaultdict(list)
    for row, days in rows:
        by_days[days].append(row)
    for days, group in by_days.items():
        text_value = retention_marker.marker(days)
        ids = [r.id for r in group]
        cleaned = db.execute(
            update(Call).where(Call.id.in_(ids), text(TRANSCRIPT_PENDING_SQL)).values(transcript=text_value).returning(Call.tenant_id)
            .execution_options(synchronize_session=False)
        ).all()
        for (tenant_id,) in cleaned:
            result.tenants.setdefault(str(tenant_id), TenantCounts(days=days)).transcripts += 1
            result.transcripts += 1
        for column_name, pending_sql in ANALYSIS_PENDING_SQL_BY_COLUMN.items():
            changed = db.execute(
                update(Call).where(Call.id.in_(ids), text(pending_sql)).values({column_name: text_value}).returning(Call.tenant_id)
                .execution_options(synchronize_session=False)
            ).all()
            for (tenant_id,) in changed:
                result.tenants.setdefault(str(tenant_id), TenantCounts(days=days)).analysis_fields += 1
                result.analysis_fields += 1
        confirmed = [r.id for r in group if r.recording_url in done]
        if confirmed:
            gone = db.execute(
                update(Call).where(Call.id.in_(confirmed), text(RECORDING_PENDING_SQL)).values(recording_url=text_value).returning(Call.tenant_id)
                .execution_options(synchronize_session=False)
            ).all()
            for (tenant_id,) in gone:
                result.tenants.setdefault(str(tenant_id), TenantCounts(days=days)).recordings += 1
                result.recordings += 1
        for r in group:
            if r.recording_url in failed:
                result.tenants.setdefault(str(r.tenant_id), TenantCounts(days=days)).recording_failures += 1
                result.recording_failures += 1
    for row, days in rows:
        result.tenants.setdefault(str(row.tenant_id), TenantCounts(days=days)).calls += 1


def cleanup_expired_calls(
    *,
    dry_run: bool,
    batch_size: int | None = None,
    max_records: int | None = None,
    time_budget_s: float | None = None,
    now: datetime | None = None,
) -> RunResult:
    """One run. Returns what happened; never raises for a missing policy table or a held lock (a database error propagates so the Celery
    task can retry: every batch already committed stays committed)."""
    started = time.monotonic()
    batch_size = max(1, batch_size or settings.retention_batch_size)
    max_records = max(1, max_records or settings.retention_max_records_per_run)
    budget = time_budget_s if time_budget_s is not None else max(1, settings.retention_soft_time_limit - TIME_MARGIN_S)
    now = now or datetime.now(timezone.utc)
    result = RunResult(status="done", dry_run=dry_run)

    def finish(status: str) -> RunResult:
        result.status = status
        result.duration_s = time.monotonic() - started
        return result

    with _run_lock() as lock:
        if lock is False:
            logger.info("RETENTION_SKIPPED another run holds the lock")
            return finish("locked")
        with SessionLocal() as db:
            if not _policy_table_exists(db):
                logger.error("RETENTION_POLICY_TABLE_MISSING nothing is deleted. Apply migration i9d5f1a3e702.")
                return finish("no_policy_table")
            groups = _group_filters(db)

            if dry_run:
                result.tenants = _count_due(db, groups, now)
                result.processed = sum(t.calls for t in result.tenants.values())
                result.transcripts = sum(t.transcripts for t in result.tenants.values())
                result.analysis_fields = sum(t.analysis_fields for t in result.tenants.values())
                result.recordings = sum(t.recordings for t in result.tenants.values())
                result.remaining = result.processed
                return finish("dry_run")

        status = "done"
        for days, tenant_filter in groups:
            last = None
            while True:
                if result.processed >= max_records:
                    status = "limit_reached"
                    break
                if time.monotonic() - started >= budget:
                    status = "time_limit"
                    break
                if not _lock_alive(lock):
                    status = "lock_lost"
                    break
                limit = min(batch_size, max_records - result.processed)
                with SessionLocal() as db:
                    stmt = (
                        select(Call.id, Call.tenant_id, Call.started_at, Call.recording_url, Call.recording_storage)
                        .where(*_due(days, tenant_filter, now))
                        .order_by(Call.started_at, Call.id)
                        .limit(limit)
                        .with_for_update(skip_locked=True, of=Call)
                    )
                    if last is not None:
                        stmt = stmt.where(
                            tuple_(Call.started_at, Call.id) > tuple_(literal(last[0], Call.started_at.type), literal(last[1], Call.id.type))
                        )
                    batch = db.execute(stmt).all()
                    if not batch:
                        break
                    _clean_batch(db, [(r, days) for r in batch], result)
                    db.commit()
                last = (batch[-1].started_at, batch[-1].id)
                result.processed += len(batch)
                if len(batch) < limit:
                    break
            if status != "done":
                break

        with SessionLocal() as db:
            result.remaining = sum(t.calls for t in _count_due(db, groups, now).values())
        return finish(status)


def write_audit_rows(result: RunResult) -> None:
    """One audit row per company that had something cleaned (counts only). Not written for a dry run: nothing changed."""
    if result.dry_run:
        return
    for tenant_key, counts in result.tenants.items():
        if tenant_key == "None" or not (counts.transcripts or counts.analysis_fields or counts.recordings or counts.recording_failures):
            continue
        audit.record_separately(
            "retention.calls_cleaned",
            tenant_id=uuid.UUID(tenant_key),
            actor_type="system",
            actor_label="retention job",
            entity_type="call",
            details={
                "retention_days": counts.days,
                "calls": counts.calls,
                "transcripts_cleaned": counts.transcripts,
                "analysis_fields_cleaned": counts.analysis_fields,
                "recordings_deleted": counts.recordings,
                "recording_delete_failures": counts.recording_failures,
            },
        )


def run_scheduled() -> RunResult:
    """What the Celery task calls: honours the switches, runs once, logs the counts, writes the audit rows."""
    if not settings.retention_enabled:
        return RunResult(status="disabled")
    dry_run = settings.retention_dry_run
    if not dry_run:
        logger.warning("RETENTION_REAL_DELETION_ON this run deletes data (RETENTION_DRY_RUN=false)")
    result = cleanup_expired_calls(dry_run=dry_run)
    logger.info("RETENTION_RUN %s", result.as_log())
    for tenant_key, counts in result.tenants.items():
        logger.info(
            "RETENTION_TENANT tenant=%s days=%d calls=%d transcripts=%d analysis_fields=%d recordings=%d recording_failures=%d",
            tenant_key, counts.days, counts.calls, counts.transcripts, counts.analysis_fields, counts.recordings, counts.recording_failures,
        )
    if result.status in ("done", "limit_reached", "time_limit", "dry_run"):
        logger.info("RETENTION_LAST_SUCCESS at=%s", datetime.now(timezone.utc).isoformat())
    write_audit_rows(result)
    return result
