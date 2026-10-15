"""DB-backed tests for merging still-pending ScheduledCall rows into GET /api/calls (2026-10-15) —
confirms a queued/scheduled row (no Call row yet) is visible as disposition="scheduled", a row
that's already been dialed (status != "pending") is never duplicated, and date-range/direction/
disposition filtering behaves correctly against the merged list.

SAFETY: same rule as test_dashboard_filters.py — these NEVER touch settings.database_url, only an
explicit, separate TEST_DATABASE_URL, skipped entirely if unset or unreachable.
"""

import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def db_session():
    if not TEST_DATABASE_URL:
        pytest.skip(
            "TEST_DATABASE_URL is not set — these tests deliberately never fall back to the "
            "app's real DATABASE_URL."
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

    from app.models.agent import Agent
    from app.models.call import Call
    from app.models.scheduled_call import ScheduledCall

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestSessionLocal()
    session.query(ScheduledCall).delete()
    session.query(Call).delete()
    session.query(Agent).filter(Agent.name.like("SchedMergeTest%")).delete()
    session.commit()
    yield session
    session.rollback()
    session.query(ScheduledCall).delete()
    session.query(Call).delete()
    session.query(Agent).filter(Agent.name.like("SchedMergeTest%")).delete()
    session.commit()
    session.close()


def _scheduled_call(session, *, scheduled_at, status="pending", caller_name="Row Name", agent_id=None):
    from app.models.scheduled_call import ScheduledCall

    sc = ScheduledCall(
        agent_id=agent_id,
        phone="+919876543210",
        caller_name=caller_name,
        caller_phone="+919876543210",
        scheduled_at=scheduled_at,
        status=status,
    )
    session.add(sc)
    session.commit()
    return sc


def test_pending_scheduled_call_appears_as_scheduled_disposition(db_session):
    from app.routers.calls import list_calls

    now = datetime.now(timezone.utc)
    sc = _scheduled_call(db_session, scheduled_at=now)

    result = list_calls(db=db_session)

    row = next(r for r in result.calls if r.id == sc.id)
    assert row.disposition == "scheduled"
    assert row.contact_name == "Row Name"
    assert row.has_recording is False
    assert row.has_transcript is False


def test_already_dialed_scheduled_call_is_not_duplicated(db_session):
    """Once the scheduler actually dials a row, its status flips away from "pending" and a real
    Call row (visible independently) takes over — merging it in here too would show it twice."""
    from app.routers.calls import list_calls

    now = datetime.now(timezone.utc)
    sc = _scheduled_call(db_session, scheduled_at=now, status="placed")

    result = list_calls(db=db_session)

    assert all(r.id != sc.id for r in result.calls)


def test_scheduled_calls_respect_since_days_filter(db_session):
    from app.routers.calls import list_calls

    now = datetime.now(timezone.utc)
    recent = _scheduled_call(db_session, scheduled_at=now - timedelta(hours=1), caller_name="Recent")
    old = _scheduled_call(db_session, scheduled_at=now - timedelta(days=100), caller_name="Old")

    result_all = list_calls(db=db_session)
    assert {recent.id, old.id}.issubset({r.id for r in result_all.calls})

    result_recent = list_calls(since_days=7, db=db_session)
    ids = {r.id for r in result_recent.calls}
    assert recent.id in ids
    assert old.id not in ids


def test_inbound_direction_filter_excludes_scheduled_calls(db_session):
    """ScheduledCall is only ever used for outbound dialing — filtering to "inbound" must exclude
    every scheduled row, not just real inbound Call rows."""
    from app.routers.calls import list_calls

    now = datetime.now(timezone.utc)
    sc = _scheduled_call(db_session, scheduled_at=now)

    result = list_calls(direction="inbound", db=db_session)
    assert all(r.id != sc.id for r in result.calls)

    result_outbound = list_calls(direction="outbound", db=db_session)
    assert any(r.id == sc.id for r in result_outbound.calls)


def test_disposition_filter_scoped_to_other_values_excludes_scheduled(db_session):
    from app.routers.calls import list_calls

    now = datetime.now(timezone.utc)
    sc = _scheduled_call(db_session, scheduled_at=now)

    result_completed_only = list_calls(disposition="completed", db=db_session)
    assert all(r.id != sc.id for r in result_completed_only.calls)

    result_scheduled_only = list_calls(disposition="scheduled", db=db_session)
    assert any(r.id == sc.id for r in result_scheduled_only.calls)
