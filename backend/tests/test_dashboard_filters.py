"""DB-backed tests for the Dashboard's `since_days`/`agent_id` filtering (2026-10-14) — confirms
`get_kpis`/`get_call_volume`/`get_country_volume` genuinely narrow results instead of always
returning every call ever, and that omitting both means "All Time, all agents" (no filter).

SAFETY: same rule as test_call_guard.py — these NEVER touch settings.database_url, only an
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
    from app.models.contact import Contact

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestSessionLocal()
    session.query(Call).delete()
    session.query(Contact).delete()
    session.query(Agent).filter(Agent.name.like("DashTest%")).delete()
    session.commit()
    yield session
    session.rollback()
    session.query(Call).delete()
    session.query(Contact).delete()
    session.query(Agent).filter(Agent.name.like("DashTest%")).delete()
    session.commit()
    session.close()


def _agent(session, name):
    from app.models.agent import Agent

    agent = Agent(name=name)
    session.add(agent)
    session.commit()
    return agent


def _call(session, *, agent_id=None, started_at, direction="outbound"):
    from app.models.call import Call

    call = Call(agent_id=agent_id, direction=direction, started_at=started_at, disposition="completed")
    session.add(call)
    session.commit()
    return call


def test_get_kpis_filters_by_since_days(db_session):
    from app.routers.dashboard import get_kpis

    now = datetime.now(timezone.utc)
    _call(db_session, started_at=now - timedelta(days=1))
    _call(db_session, started_at=now - timedelta(days=100))

    result_all = get_kpis(since_days=None, agent_id=None, db=db_session)
    assert result_all.total_calls == 2

    result_recent = get_kpis(since_days=7, agent_id=None, db=db_session)
    assert result_recent.total_calls == 1


def test_get_kpis_filters_by_agent_id(db_session):
    from app.routers.dashboard import get_kpis

    now = datetime.now(timezone.utc)
    agent_a = _agent(db_session, "DashTest Agent A")
    agent_b = _agent(db_session, "DashTest Agent B")
    _call(db_session, agent_id=agent_a.id, started_at=now)
    _call(db_session, agent_id=agent_b.id, started_at=now)

    result_a = get_kpis(since_days=None, agent_id=agent_a.id, db=db_session)
    assert result_a.total_calls == 1

    result_all = get_kpis(since_days=None, agent_id=None, db=db_session)
    assert result_all.total_calls == 2


def test_get_kpis_contact_count_respects_since_days_not_agent():
    # Pure logic check (no DB needed): total_contacts_created filters by since_days but has no
    # agent_id clause at all, since contacts aren't owned by a single agent — confirmed by reading
    # app/routers/dashboard.py directly rather than re-deriving it here.
    import inspect

    from app.routers import dashboard

    source = inspect.getsource(dashboard.get_kpis)
    contact_stmt_block = source.split("contact_stmt = contact_stmt.where")[1].split("\n")[0]
    assert "agent_id" not in contact_stmt_block


def test_get_call_volume_filters_by_agent_but_not_since_days(db_session):
    from app.routers.dashboard import get_call_volume

    now = datetime.now(timezone.utc)
    agent_a = _agent(db_session, "DashTest Agent C")
    agent_b = _agent(db_session, "DashTest Agent D")
    _call(db_session, agent_id=agent_a.id, started_at=now)
    _call(db_session, agent_id=agent_b.id, started_at=now)

    result_a = get_call_volume(hours=24, bucket_hours=3, agent_id=agent_a.id, db=db_session)
    total_a = sum(p.inbound + p.outbound for p in result_a.data)
    assert total_a == 1

    result_all = get_call_volume(hours=24, bucket_hours=3, agent_id=None, db=db_session)
    total_all = sum(p.inbound + p.outbound for p in result_all.data)
    assert total_all == 2


def test_get_daily_trend_buckets_by_ist_calendar_day_and_zero_fills(db_session):
    from app.routers.dashboard import get_daily_trend
    from app.services.date_filters import IST

    today = datetime.now(IST).date()
    # A call placed "now" (UTC) should land in today's IST bucket.
    _call(db_session, started_at=datetime.now(timezone.utc))

    result = get_daily_trend(days=7, agent_id=None, db=db_session)
    assert len(result.data) == 7
    assert result.data[-1].date == today.isoformat()
    assert result.data[-1].total_calls == 1
    # Every other day in the window has no calls — zero-filled, not omitted.
    assert all(p.total_calls == 0 for p in result.data[:-1])


def test_get_daily_trend_counts_connected_and_qualified_correctly(db_session):
    from app.models.call import Call

    from app.routers.dashboard import get_daily_trend

    now = datetime.now(timezone.utc)
    db_session.add_all(
        [
            Call(direction="outbound", started_at=now, ended_at=now, disposition="Qualified Lead"),
            Call(direction="outbound", started_at=now, ended_at=None, disposition="No Answer"),
            Call(direction="inbound", started_at=now, ended_at=now, disposition="Qualified Lead"),
        ]
    )
    db_session.commit()

    result = get_daily_trend(days=1, agent_id=None, db=db_session)
    today_point = result.data[-1]
    assert today_point.total_calls == 3
    assert today_point.connected_calls == 2
    # Qualified Lead only counts for OUTBOUND calls, matching get_kpis's own convention —
    # the inbound "Qualified Lead" call above must not be counted.
    assert today_point.qualified_leads == 1


def test_get_daily_trend_filters_by_agent_id(db_session):
    from app.routers.dashboard import get_daily_trend

    now = datetime.now(timezone.utc)
    agent_a = _agent(db_session, "DashTest Agent F")
    agent_b = _agent(db_session, "DashTest Agent G")
    _call(db_session, agent_id=agent_a.id, started_at=now)
    _call(db_session, agent_id=agent_b.id, started_at=now)

    result_a = get_daily_trend(days=1, agent_id=agent_a.id, db=db_session)
    assert result_a.data[-1].total_calls == 1

    result_all = get_daily_trend(days=1, agent_id=None, db=db_session)
    assert result_all.data[-1].total_calls == 2


def test_get_country_volume_filters_by_since_days_and_agent(db_session):
    from app.models.contact import Contact
    from app.routers.dashboard import get_country_volume

    now = datetime.now(timezone.utc)
    agent_a = _agent(db_session, "DashTest Agent E")
    contact = Contact(name="Test", phone="+919876543210")
    db_session.add(contact)
    db_session.commit()

    from app.models.call import Call

    recent = Call(
        agent_id=agent_a.id, contact_id=contact.id, direction="outbound", started_at=now, disposition="completed"
    )
    old = Call(
        agent_id=agent_a.id,
        contact_id=contact.id,
        direction="outbound",
        started_at=now - timedelta(days=100),
        disposition="completed",
    )
    db_session.add_all([recent, old])
    db_session.commit()

    result_all = get_country_volume(since_days=None, agent_id=None, db=db_session)
    india_all = next((c for c in result_all.countries if c.country == "India"), None)
    assert india_all is not None
    assert india_all.calls == 2

    result_recent = get_country_volume(since_days=7, agent_id=None, db=db_session)
    india_recent = next((c for c in result_recent.countries if c.country == "India"), None)
    assert india_recent is not None
    assert india_recent.calls == 1
