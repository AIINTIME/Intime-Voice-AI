"""DB-backed tests for the active-call capacity guard (app/services/call_guard.py).

SAFETY: these NEVER use settings.database_url / the app's real .env connection — that could be
(and, once, briefly was, before this guard existed) a real shared dev/staging database, and
these tests DELETE rows from `calls`. They only run against an explicitly separate
TEST_DATABASE_URL env var, and are skipped entirely if it isn't set or isn't reachable. To run
them locally: set TEST_DATABASE_URL to a disposable Postgres instance (e.g. a local Docker
container or a throwaway Neon branch) before invoking pytest.
"""

import os
from datetime import datetime, timedelta, timezone

import pytest

from app.config import settings
from app.models.call import Call
from app.services.call_guard import count_active_calls, reap_stale_active_call, reserve_call_slot

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def db_session():
    if not TEST_DATABASE_URL:
        pytest.skip(
            "TEST_DATABASE_URL is not set — these tests deliberately never fall back to the "
            "app's real DATABASE_URL (see this file's module docstring)."
        )
    try:
        import psycopg

        raw_url = TEST_DATABASE_URL.replace("postgresql+psycopg://", "postgresql://")
        conn = psycopg.connect(raw_url, connect_timeout=2)
        conn.close()
    except Exception as e:
        pytest.skip(f"TEST_DATABASE_URL is not reachable ({TEST_DATABASE_URL}): {e}")

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestSessionLocal()
    session.query(Call).delete()
    session.commit()
    yield session
    session.rollback()
    session.close()


def _add_active_call(session) -> Call:
    call = Call(direction="outbound", started_at=datetime.now(timezone.utc), disposition="in_progress")
    session.add(call)
    session.commit()
    return call


def test_count_active_calls_zero_when_none_in_progress(db_session):
    assert count_active_calls(db_session) == 0


def test_reserve_call_slot_true_when_under_capacity(db_session, monkeypatch):
    monkeypatch.setattr(settings, "max_active_calls", 2)
    _add_active_call(db_session)  # 1 active, capacity 2 — room for one more

    assert reserve_call_slot(db_session) is True
    # Caller is expected to add+commit its own Call row while still "holding" the slot; simulate
    # that here so the fixture's teardown doesn't leave an open transaction.
    _add_active_call(db_session)
    assert count_active_calls(db_session) == 2


def test_reserve_call_slot_false_at_capacity(db_session, monkeypatch):
    monkeypatch.setattr(settings, "max_active_calls", 2)
    _add_active_call(db_session)
    _add_active_call(db_session)

    assert reserve_call_slot(db_session) is False
    # Rejecting must not leave the session mid-transaction (reserve_call_slot rolls back on the
    # no-capacity path) — a subsequent independent operation should work normally.
    assert count_active_calls(db_session) == 2


def test_reap_stale_active_call_marks_old_call_failed(db_session, monkeypatch):
    monkeypatch.setattr(settings, "max_call_age_minutes", 10)
    old_started = datetime.now(timezone.utc) - timedelta(minutes=20)
    call = Call(direction="outbound", started_at=old_started, disposition="in_progress")
    db_session.add(call)
    db_session.commit()

    reap_stale_active_call(db_session)

    db_session.refresh(call)
    assert call.disposition == "failed"
    assert count_active_calls(db_session) == 0


def test_reap_stale_active_call_leaves_recent_call_alone(db_session, monkeypatch):
    monkeypatch.setattr(settings, "max_call_age_minutes", 10)
    call = Call(direction="outbound", started_at=datetime.now(timezone.utc), disposition="in_progress")
    db_session.add(call)
    db_session.commit()

    reap_stale_active_call(db_session)

    db_session.refresh(call)
    assert call.disposition == "in_progress"
