"""DB-backed tests for the scheduler's single-active-call / single-dial-per-tick behavior
(app/services/scheduler.py). Same safety rule as test_call_guard.py: NEVER touches
settings.database_url — only an explicit, separate TEST_DATABASE_URL, skipped entirely if unset
or unreachable. See test_call_guard.py's module docstring for why that matters.
"""

import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.config import settings
from app.models.call import Call
from app.models.contact import Contact
from app.models.scheduled_call import ScheduledCall
from app.services import scheduler as sch

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def db_session(monkeypatch):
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
    monkeypatch.setattr(sch, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(settings, "public_base_url", "https://example.test")
    monkeypatch.setattr(settings, "vobiz_caller_id", "+10000000000")

    session = TestSessionLocal()
    session.query(ScheduledCall).delete()
    session.query(Call).delete()
    session.query(Contact).delete()
    session.commit()
    yield session
    session.rollback()
    session.close()


def _make_contact(session):
    contact = Contact(name="Test Contact", phone="+919999999999")
    session.add(contact)
    session.commit()
    return contact


def test_scheduler_skips_when_a_call_is_already_active(db_session, monkeypatch):
    contact = _make_contact(db_session)
    active_call = Call(direction="outbound", started_at=datetime.now(timezone.utc), disposition="in_progress")
    db_session.add(active_call)
    due = ScheduledCall(
        contact_id=contact.id,
        phone=contact.phone,
        scheduled_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        status="pending",
    )
    db_session.add(due)
    db_session.commit()

    place_call_calls = []
    monkeypatch.setattr(sch.vobiz, "place_call", lambda **kw: place_call_calls.append(kw))

    sch._place_due_calls()

    assert place_call_calls == []
    db_session.refresh(due)
    assert due.status == "pending"  # left alone, will be retried once the active call ends


def test_scheduler_dials_only_the_earliest_due_call(db_session, monkeypatch):
    contact = _make_contact(db_session)
    now = datetime.now(timezone.utc)
    earlier = ScheduledCall(contact_id=contact.id, phone=contact.phone, scheduled_at=now - timedelta(minutes=10), status="pending")
    later = ScheduledCall(contact_id=contact.id, phone=contact.phone, scheduled_at=now - timedelta(minutes=1), status="pending")
    db_session.add_all([earlier, later])
    db_session.commit()

    place_call_calls = []
    monkeypatch.setattr(sch.vobiz, "place_call", lambda **kw: place_call_calls.append(kw) or {"request_uuid": "vobiz-abc"})

    sch._place_due_calls()

    assert len(place_call_calls) == 1
    db_session.refresh(earlier)
    db_session.refresh(later)
    assert earlier.status == "placed"
    assert later.status == "pending"  # untouched this tick — will go out on the next poll

    active_calls = db_session.query(Call).filter(Call.disposition == "in_progress").all()
    assert len(active_calls) == 1
    assert active_calls[0].vobiz_call_uuid == "vobiz-abc"
