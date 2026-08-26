"""DB-backed tests for the single-active-call guard (app/services/call_guard.py).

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
from app.services.call_guard import has_active_call, reap_stale_active_call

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


def test_has_active_call_false_when_none_in_progress(db_session):
    assert has_active_call(db_session) is False


def test_has_active_call_true_when_one_in_progress(db_session):
    call = Call(direction="outbound", started_at=datetime.now(timezone.utc), disposition="in_progress")
    db_session.add(call)
    db_session.commit()

    assert has_active_call(db_session) is True


def test_reap_stale_active_call_marks_old_call_failed(db_session, monkeypatch):
    monkeypatch.setattr(settings, "max_call_age_minutes", 10)
    old_started = datetime.now(timezone.utc) - timedelta(minutes=20)
    call = Call(direction="outbound", started_at=old_started, disposition="in_progress")
    db_session.add(call)
    db_session.commit()

    reap_stale_active_call(db_session)

    db_session.refresh(call)
    assert call.disposition == "failed"
    assert has_active_call(db_session) is False


def test_reap_stale_active_call_leaves_recent_call_alone(db_session, monkeypatch):
    monkeypatch.setattr(settings, "max_call_age_minutes", 10)
    call = Call(direction="outbound", started_at=datetime.now(timezone.utc), disposition="in_progress")
    db_session.add(call)
    db_session.commit()

    reap_stale_active_call(db_session)

    db_session.refresh(call)
    assert call.disposition == "in_progress"
