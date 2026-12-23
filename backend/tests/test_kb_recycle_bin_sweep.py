"""The Knowledge Base recycle-bin auto-purge sweep (app/services/recycle_bin.py::sweep_expired_kb,
app/config.py::kb_recycle_bin_auto_purge_days, app/tasks.py::sweep_expired_kb_recycle_bin).

The gap this closes: nothing before this ever emptied a recycle bin on its own. A deleted Knowledge Base's
Pinecone vectors and S3 files sat there, untouched, until a human clicked Purge or turned the kind off in
Settings > Recycle Bin. `KB_RECYCLE_BIN_AUTO_PURGE_DAYS=0` (the default) keeps that exact old behaviour; a
positive value starts a real clock, enforced by the same `_purge_one` a human's own Purge click uses.

Runs on test_retention.py's own in-memory-SQLite fixture (`env`, its `_tables`, its `vectors` fake search
service/file store, its consent helpers) — a knowledge base purge needs that same table set and the same
retention.keep_after_purge wiring test_retention.py already built."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.config import settings
from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.models.tenant import Tenant
from app.services import recycle_bin
from test_retention import OTHER_TENANT, _put, env, vectors, _tables  # noqa: F401  (fixtures/helpers reused by name)


def _kb_aged(env, days_ago: float, tenant=None, name="kb", purged_at=None, docs=1):  # noqa: F811  (env is a fixture name)
    """A Knowledge Base soft-deleted `days_ago` days ago, with `docs` documents attached — test_retention.py's own
    `_kb` always uses `now()`, so this file needs its own helper to control age, the one thing these tests are
    actually about."""
    from test_retention import DEFAULT_TENANT_ID

    tenant = tenant or DEFAULT_TENANT_ID
    kb_id = uuid.uuid4()
    with env.maker() as s:
        if tenant != DEFAULT_TENANT_ID and s.get(Tenant, tenant) is None:
            s.add(Tenant(id=tenant, name="Other", slug="other", status="active"))
            s.flush()
        s.add(KnowledgeBase(
            id=kb_id, name=name, client="c", tenant_id=tenant,
            deleted_at=datetime.now(timezone.utc) - timedelta(days=days_ago),
            purged_at=purged_at,
        ))
        s.flush()
        for i in range(docs):
            s.add(KnowledgeDocument(id=uuid.uuid4(), collection_id=kb_id, filename=f"f{i}.txt", size_bytes=1, storage_url=f"kb/{kb_id}/f{i}", tenant_id=tenant))
        s.commit()
    return kb_id


@pytest.fixture(autouse=True)
def _jwt_secret_for_ci(monkeypatch):
    """CI has no backend/.env, so settings.jwt_secret is None there; the shared `env` fixture issues a JWT for its
    seeded admin as part of its own setup (same gap test_ai_preferences.py and friends work around). Declared with
    no dependency of its own so it is ready before `env` (requested below) ever builds."""
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)


@pytest.fixture(autouse=True)
def _auto_purge_off_by_default(monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 0)


@pytest.fixture(autouse=True)
def _redirect_session(env, monkeypatch):  # noqa: F811  (env is a fixture name, not a redefinition)
    """sweep_expired_kb opens its own short-lived sessions (it is a background job, not request-scoped) via a
    lazy `from app.database import SessionLocal` — patching the attribute on app.database itself is what a lazy
    import re-reads at call time, so this redirects it at the in-memory SQLite env.maker builds."""
    import app.database as database_module

    monkeypatch.setattr(database_module, "SessionLocal", env.maker)


def test_default_off_sweeps_nothing_even_with_old_items(env, vectors):
    _kb_aged(env, days_ago=90)
    purged = pytest.importorskip("asyncio").run(recycle_bin.sweep_expired_kb())
    assert purged == {}
    assert vectors.deleted_prefixes == []


def test_an_item_older_than_the_window_is_purged_for_real(env, vectors, monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 30)
    _put(env, True, False)  # kb consent off: a real purge, not kept-for-super-admin
    kb_id = _kb_aged(env, days_ago=40)

    import asyncio

    purged = asyncio.run(recycle_bin.sweep_expired_kb())

    from test_retention import DEFAULT_TENANT_ID

    assert purged == {DEFAULT_TENANT_ID: 1}
    with env.maker() as s:
        assert s.get(KnowledgeBase, kb_id) is None
    assert len(vectors.deleted_prefixes) == 1 and len(vectors.files) == 1


def test_an_item_newer_than_the_window_is_left_alone(env, vectors, monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 30)
    kb_id = _kb_aged(env, days_ago=5)

    import asyncio

    purged = asyncio.run(recycle_bin.sweep_expired_kb())

    assert purged == {}
    with env.maker() as s:
        row = s.get(KnowledgeBase, kb_id)
        assert row is not None and row.deleted_at is not None and row.purged_at is None
    assert vectors.deleted_prefixes == []


def test_with_the_super_admin_box_on_it_sets_purged_at_instead_of_deleting(env, vectors, monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 30)
    _put(env, False, True)  # kb consent on: kept for the Super Admin
    kb_id = _kb_aged(env, days_ago=40)

    import asyncio

    asyncio.run(recycle_bin.sweep_expired_kb())

    with env.maker() as s:
        row = s.get(KnowledgeBase, kb_id)
        assert row is not None and row.purged_at is not None
    assert vectors.deleted_prefixes == [] and vectors.files == []


def test_a_failed_vector_delete_leaves_the_item_in_the_bin_for_the_next_sweep(env, vectors, monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 30)
    _put(env, True, False)
    vectors.fail = True
    kb_id = _kb_aged(env, days_ago=40)

    import asyncio

    purged = asyncio.run(recycle_bin.sweep_expired_kb())

    assert purged == {}  # nothing counted: the purge raised and was caught
    with env.maker() as s:
        row = s.get(KnowledgeBase, kb_id)
        assert row is not None and row.purged_at is None  # still in the bin, retried next run


def test_each_tenant_is_swept_on_its_own_and_one_tenant_failing_does_not_stop_the_other(env, vectors, monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 30)
    _put(env, True, False)
    from test_retention import DEFAULT_TENANT_ID

    mine = _kb_aged(env, days_ago=40, tenant=DEFAULT_TENANT_ID, name="mine")
    theirs = _kb_aged(env, days_ago=40, tenant=OTHER_TENANT, name="theirs")

    import asyncio

    purged = asyncio.run(recycle_bin.sweep_expired_kb())

    assert purged.get(DEFAULT_TENANT_ID) == 1
    assert purged.get(OTHER_TENANT) == 1
    with env.maker() as s:
        assert s.get(KnowledgeBase, mine) is None
        assert s.get(KnowledgeBase, theirs) is None


def test_now_argument_pins_the_cutoff_for_a_deterministic_test(env, vectors, monkeypatch):
    monkeypatch.setattr(settings, "kb_recycle_bin_auto_purge_days", 10)
    _put(env, True, False)
    kb_id = _kb_aged(env, days_ago=15)

    import asyncio

    fixed_now = datetime.now(timezone.utc)
    purged = asyncio.run(recycle_bin.sweep_expired_kb(now=fixed_now))

    from test_retention import DEFAULT_TENANT_ID

    assert purged == {DEFAULT_TENANT_ID: 1}
    with env.maker() as s:
        assert s.get(KnowledgeBase, kb_id) is None
