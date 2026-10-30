"""DB-backed tests for cancelling scheduled calls (TRK — Calls History "Reject" + "Cancel All").

Real production data showed 6,848 real "pending" ScheduledCall rows backlogged — a new
manually-triggered test call has to wait behind every one of them, since the scheduler dials
strictly in scheduled_at order, one row at a time per poll tick (see scheduler.py's own FIFO
behavior). Until now there was no way to cancel a queued call at all, individually or in bulk.

Same safety rule as test_scheduler.py/test_call_guard.py: NEVER touches settings.database_url —
only an explicit, separate TEST_DATABASE_URL, skipped entirely if unset or unreachable.
"""

import os
from datetime import datetime, timedelta, timezone

import pytest

from app.models.contact import Contact
from app.models.scheduled_call import ScheduledCall
from app.services import scheduler as sch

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

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestSessionLocal()
    session.query(ScheduledCall).delete()
    session.query(Contact).delete()
    session.commit()
    yield session
    session.rollback()
    session.query(ScheduledCall).delete()
    session.query(Contact).delete()
    session.commit()
    session.close()


def _pending(session, *, minutes_ago=1):
    contact = Contact(name="Test Contact", phone="+919999999999")
    session.add(contact)
    session.commit()
    sc = ScheduledCall(
        contact_id=contact.id,
        phone=contact.phone,
        scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=minutes_ago),
        status="pending",
    )
    session.add(sc)
    session.commit()
    return sc


def test_cancel_scheduled_call_sets_cancelled_status(db_session):
    from app.routers.scheduled_calls import cancel_scheduled_call

    sc = _pending(db_session)
    cancel_scheduled_call(sc.id, db=db_session)
    db_session.refresh(sc)
    assert sc.status == "cancelled"


def test_cancel_scheduled_call_404_for_unknown_id(db_session):
    import uuid

    from fastapi import HTTPException

    from app.routers.scheduled_calls import cancel_scheduled_call

    with pytest.raises(HTTPException) as exc:
        cancel_scheduled_call(uuid.uuid4(), db=db_session)
    assert exc.value.status_code == 404


def test_cancel_scheduled_call_rejects_already_placed_row(db_session):
    from fastapi import HTTPException

    from app.routers.scheduled_calls import cancel_scheduled_call

    sc = _pending(db_session)
    sc.status = "placed"
    db_session.commit()

    with pytest.raises(HTTPException) as exc:
        cancel_scheduled_call(sc.id, db=db_session)
    assert exc.value.status_code == 409
    db_session.refresh(sc)
    assert sc.status == "placed"  # untouched, not silently overwritten


def test_cancelled_row_never_picked_up_by_scheduler(db_session, monkeypatch):
    """The real guarantee this whole feature depends on: a cancelled row must never be dialed."""
    from app.routers.scheduled_calls import cancel_scheduled_call

    sc = _pending(db_session)
    cancel_scheduled_call(sc.id, db=db_session)

    place_call_calls = []
    monkeypatch.setattr(sch, "SessionLocal", lambda: db_session)
    monkeypatch.setattr(sch.vobiz, "place_call", lambda **kw: place_call_calls.append(kw))
    monkeypatch.setattr(sch.time, "sleep", lambda seconds: None)

    sch._place_due_calls()

    assert place_call_calls == []
    db_session.refresh(sc)
    assert sc.status == "cancelled"


def test_cancel_all_cancels_every_pending_row_only(db_session):
    from app.routers.scheduled_calls import cancel_all_scheduled_calls

    pending_a = _pending(db_session)
    pending_b = _pending(db_session)
    already_placed = _pending(db_session)
    already_placed.status = "placed"
    db_session.commit()

    result = cancel_all_scheduled_calls(db=db_session)

    assert result == {"cancelled": 2}
    db_session.refresh(pending_a)
    db_session.refresh(pending_b)
    db_session.refresh(already_placed)
    assert pending_a.status == "cancelled"
    assert pending_b.status == "cancelled"
    assert already_placed.status == "placed"  # never touched — it already went out
