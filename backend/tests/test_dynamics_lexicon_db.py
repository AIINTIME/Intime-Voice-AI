"""H17: the lexicon loader's query, run against in-memory SQLite (not Postgres, and not the migration)."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.dynamics import lexicon_db
from app.models.dynamics_lexicon import DynamicsLexicon

T1, T2 = uuid.uuid4(), uuid.uuid4()
NOW = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://")
    # Plain SQLite DDL: the model's Postgres-only server default (gen_random_uuid()) is not valid SQLite. Column names match the model.
    with engine.begin() as conn:
        conn.exec_driver_sql(
            "CREATE TABLE dynamics_lexicon (id CHAR(32) PRIMARY KEY, tenant_id CHAR(32) NOT NULL, version VARCHAR NOT NULL, "
            "entries JSON NOT NULL, active BOOLEAN NOT NULL, created_at DATETIME)"
        )
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr("app.database.SessionLocal", Session)
    lexicon_db._store._cache.clear()
    yield Session
    lexicon_db._store._cache.clear()


def _add(Session, tenant, version, entries, *, active=True, age_min=0):
    s = Session()
    s.add(DynamicsLexicon(tenant_id=tenant, version=version, entries=entries, active=active, created_at=NOW - timedelta(minutes=age_min)))
    s.commit()
    s.close()


def test_newest_active_row_wins(db):
    _add(db, T1, "v1", {"BHK": "old"}, age_min=30)
    _add(db, T1, "v2", {"BHK": "bee aitch kay"}, age_min=5)
    assert lexicon_db.fetch_lexicon(T1) == ("v2", {"BHK": "bee aitch kay"})


def test_inactive_rows_are_ignored(db):
    _add(db, T1, "v1", {"BHK": "old"}, age_min=30)
    _add(db, T1, "v2", {"BHK": "new"}, active=False, age_min=5)
    assert lexicon_db.fetch_lexicon(T1) == ("v1", {"BHK": "old"})


def test_another_tenants_rows_are_never_returned(db):
    _add(db, T2, "v1", {"BHK": "tenant two"})
    assert lexicon_db.fetch_lexicon(T1) == ("", {})


def test_no_row_means_no_lexicon(db):
    assert lexicon_db.fetch_lexicon(T1) == ("", {})
    assert lexicon_db.lexicon_for_tenant(T1).apply("BHK") == "BHK"
    assert lexicon_db.lexicon_version_for(type("A", (), {"tenant_id": T1})()) == ""


def test_store_applies_the_entries_and_exposes_the_version(db):
    _add(db, T1, "v7", {"EMI": "ee em eye", "बीएचके": "bee aitch kay"})
    lex = lexicon_db.lexicon_for_tenant(T1)
    assert lex.version == "v7" and lex.apply("my EMI and बीएचके") == "my ee em eye and bee aitch kay"
    assert lexicon_db.lexicon_version_for(type("A", (), {"tenant_id": T1})()) == "v7"


def test_a_broken_database_gives_an_empty_lexicon_not_an_error(monkeypatch):
    def boom():
        raise RuntimeError("db down")

    monkeypatch.setattr("app.database.SessionLocal", boom)
    lexicon_db._store._cache.clear()
    assert lexicon_db.lexicon_for_tenant(T1).apply("BHK") == "BHK"
    lexicon_db._store._cache.clear()
