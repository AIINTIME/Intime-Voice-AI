"""DB-backed tests for manually force-ending an in_progress call (Calls History "Reject"/force-end
for live/stuck calls) — backend/app/routers/calls.py::force_end_call.

Real production data showed exactly 3 in_progress rows (matching settings.max_active_calls == 3
exactly) — new calls could not be placed until one of these three slots freed up. Unlike a
"scheduled" row (which hasn't happened yet), an in_progress row MAY be a genuinely live call —
this endpoint actually tears down the LiveKit room via livekit_dispatch.end_call(), which is
mocked here rather than ever calling the real LiveKit API in tests.

Same safety rule as test_scheduler.py/test_call_guard.py: NEVER touches settings.database_url —
only an explicit, separate TEST_DATABASE_URL, skipped entirely if unset or unreachable.
"""

import os
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import pytest

from app.config import settings
from app.models.call import Call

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
    session.query(Call).delete()
    session.commit()
    yield session
    session.rollback()
    session.query(Call).delete()
    session.commit()
    session.close()


def _in_progress_call(session, *, minutes_old=2):
    call = Call(
        direction="outbound",
        started_at=datetime.now(timezone.utc) - timedelta(minutes=minutes_old),
        disposition="in_progress",
    )
    session.add(call)
    session.commit()
    return call


async def test_force_end_fresh_call_ends_it_and_calls_end_call(db_session, monkeypatch):
    from app.routers import calls as calls_router

    call = _in_progress_call(db_session, minutes_old=2)  # well under the stale threshold
    mock_end_call = AsyncMock()
    monkeypatch.setattr(calls_router.livekit_dispatch, "end_call", mock_end_call)

    result = await calls_router.force_end_call(call.id, db=db_session)

    mock_end_call.assert_awaited_once_with(f"call-{call.id}")
    assert result.ended is True
    assert result.was_stale is False
    db_session.refresh(call)
    assert call.disposition == "failed"
    assert call.ended_at is not None


async def test_force_end_stale_call_flags_was_stale(db_session, monkeypatch):
    from app.routers import calls as calls_router

    call = _in_progress_call(db_session, minutes_old=settings.max_call_age_minutes + 5)
    monkeypatch.setattr(calls_router.livekit_dispatch, "end_call", AsyncMock())

    result = await calls_router.force_end_call(call.id, db=db_session)

    assert result.was_stale is True
    db_session.refresh(call)
    assert call.disposition == "failed"


async def test_force_end_404_for_unknown_call(db_session, monkeypatch):
    import uuid

    from fastapi import HTTPException

    from app.routers import calls as calls_router

    monkeypatch.setattr(calls_router.livekit_dispatch, "end_call", AsyncMock())

    with pytest.raises(HTTPException) as exc:
        await calls_router.force_end_call(uuid.uuid4(), db=db_session)
    assert exc.value.status_code == 404


async def test_force_end_rejects_non_in_progress_call(db_session, monkeypatch):
    from fastapi import HTTPException

    from app.routers import calls as calls_router

    call = _in_progress_call(db_session)
    call.disposition = "completed"
    db_session.commit()
    mock_end_call = AsyncMock()
    monkeypatch.setattr(calls_router.livekit_dispatch, "end_call", mock_end_call)

    with pytest.raises(HTTPException) as exc:
        await calls_router.force_end_call(call.id, db=db_session)
    assert exc.value.status_code == 409
    mock_end_call.assert_not_awaited()
    db_session.refresh(call)
    assert call.disposition == "completed"  # untouched


async def test_force_end_finalizes_db_even_if_room_already_gone(db_session, monkeypatch):
    """The LiveKit room may already be deleted (call ended on its own, or a genuinely stale row
    with no real room left) — end_call() raising must not block finalizing the DB row, since the
    actual goal (free the capacity slot) is still correct either way."""
    from app.routers import calls as calls_router

    call = _in_progress_call(db_session, minutes_old=2)
    mock_end_call = AsyncMock(side_effect=Exception("room not found"))
    monkeypatch.setattr(calls_router.livekit_dispatch, "end_call", mock_end_call)

    result = await calls_router.force_end_call(call.id, db=db_session)

    assert result.ended is True
    db_session.refresh(call)
    assert call.disposition == "failed"
    assert call.ended_at is not None
