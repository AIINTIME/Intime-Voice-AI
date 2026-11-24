"""/ready: a real DB connectivity check, distinct from /health's plain liveness answer. Exercises
both outcomes directly by faking the DB session app/main.py's /ready uses (a one-off SELECT 1, not
the usual per-request get_db dependency)."""

import os

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

from fastapi.testclient import TestClient  # noqa: E402

import app.main as main  # noqa: E402


class _FakeSession:
    def __init__(self, fail: bool):
        self._fail = fail

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        return False

    def execute(self, *args, **kwargs):
        if self._fail:
            raise RuntimeError("connection refused")


def test_ready_returns_200_when_the_database_answers(monkeypatch):
    monkeypatch.setattr(main, "SessionLocal", lambda: _FakeSession(fail=False))
    resp = TestClient(main.app).get("/ready")
    assert resp.status_code == 200
    assert resp.json() == {"ok": True, "database": "reachable"}


def test_ready_returns_503_when_the_database_is_unreachable(monkeypatch):
    monkeypatch.setattr(main, "SessionLocal", lambda: _FakeSession(fail=True))
    resp = TestClient(main.app).get("/ready")
    assert resp.status_code == 503
    assert resp.json() == {"ok": False, "database": "unreachable"}
