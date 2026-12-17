"""GET /api/calls/{id}/recording (app/routers/calls.py::get_call_recording) — streams the
recording through this backend instead of ever returning an S3 URL (presigned or otherwise), the
real security decision made 2026-11-24 (see app/services/s3_storage.py::stream_recording and the
removed presigned_recording_url call in _to_call_out). S3 itself is mocked throughout; this is
about the route's own behavior (auth/scoping via get_scoped, 404s, headers), not S3 connectivity.

Same safety rule as test_force_end_call.py: NEVER touches settings.database_url — only an
explicit, separate TEST_DATABASE_URL, skipped entirely if unset or unreachable.
"""

import os
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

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

    from app.models.call import Call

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


def _call(session, *, recording_url="recordings/abc123.mp3"):
    from app.models.call import Call

    call = Call(
        direction="outbound",
        started_at=datetime.now(timezone.utc),
        disposition="completed",
        recording_url=recording_url,
    )
    session.add(call)
    session.commit()
    return call


class _FakeStreamingBody:
    def __init__(self, data: bytes):
        self._data = data

    def iter_chunks(self, chunk_size):
        yield self._data


async def test_streams_the_recording_with_a_download_filename(db_session, monkeypatch, legacy_tenancy):
    from app.routers import calls as calls_router

    call = _call(db_session)
    monkeypatch.setattr(
        calls_router,
        "stream_recording",
        lambda *a, **k: (_FakeStreamingBody(b"fake mp3 bytes"), 14, "audio/mpeg"),
    )

    response = calls_router.get_call_recording(call.id, db=db_session)

    assert response.media_type == "audio/mpeg"
    assert response.headers["Content-Length"] == "14"
    assert "attachment" in response.headers["Content-Disposition"]
    assert str(call.id)[:8] in response.headers["Content-Disposition"]
    # StreamingResponse wraps a plain sync generator (boto3's StreamingBody.iter_chunks) in
    # iterate_in_threadpool, turning body_iterator into an async iterator — not something a
    # plain `b"".join(...)` can consume directly.
    chunks = [chunk async for chunk in response.body_iterator]
    assert b"".join(chunks) == b"fake mp3 bytes"


def test_404_when_the_call_has_no_recording(db_session, monkeypatch, legacy_tenancy):
    from app.routers import calls as calls_router

    call = _call(db_session, recording_url=None)
    monkeypatch.setattr(calls_router, "stream_recording", lambda *a, **k: pytest.fail("should not be called"))

    with pytest.raises(HTTPException) as exc:
        calls_router.get_call_recording(call.id, db=db_session)
    assert exc.value.status_code == 404


def test_404_when_s3_has_nothing_for_that_key(db_session, monkeypatch, legacy_tenancy):
    """stream_recording returns None on any S3-side failure (missing object, misconfigured
    bucket) — the route must turn that into a 404, not a 500."""
    from app.routers import calls as calls_router

    call = _call(db_session)
    monkeypatch.setattr(calls_router, "stream_recording", lambda *a, **k: None)

    with pytest.raises(HTTPException) as exc:
        calls_router.get_call_recording(call.id, db=db_session)
    assert exc.value.status_code == 404


def test_404_for_an_unknown_call_id(db_session, monkeypatch, legacy_tenancy):
    import uuid

    from app.routers import calls as calls_router

    monkeypatch.setattr(calls_router, "stream_recording", lambda *a, **k: pytest.fail("should not be called"))

    with pytest.raises(HTTPException) as exc:
        calls_router.get_call_recording(uuid.uuid4(), db=db_session)
    assert exc.value.status_code == 404
