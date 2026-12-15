"""The Knowledge Base permission and limits of a company (table sa_kb_details, app/services/kb_limits.py).

'enabled' row: new collections and uploads are allowed, each file at most max_file_size_mb, and the company's documents in total (all its
collections together) at most max_number_of_files. 'disabled' row or no row: no permission to set up a Knowledge Base. No table in the
database (an older one): nothing is enforced. Runs the real routes on in-memory SQLite (fixtures of test_tenant_storage.py); storing the
file and indexing it are faked so only the rules are under test."""

import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import event, select, text

from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.models.tenant import DEFAULT_TENANT_ID
from app.routers import knowledge as kb_router
from app.services import storage, vector_store

from test_storage_switch import URL, audit_on  # noqa: F401  (fixture is used by name)
from test_tenant_storage import OTHER, _config, env  # noqa: F401  (_config sets JWT_SECRET, which CI has no .env for)

KB = "/api/kb/collections"
CSV = ("a.csv", b"name,city\nAsha,Kolkata\n", "text/csv")


@pytest.fixture(autouse=True)
def _ids_on_sqlite():
    """Postgres makes the id (gen_random_uuid()); SQLite has no such function, so the create route needs one here."""

    def give_id(mapper, connection, target):
        if target.id is None:
            target.id = uuid.uuid4()

    for model in (KnowledgeBase, KnowledgeDocument):
        event.listen(model, "before_insert", give_id)
    yield
    for model in (KnowledgeBase, KnowledgeDocument):
        event.remove(model, "before_insert", give_id)


@pytest.fixture()
def stored(monkeypatch):
    """Storing the file and indexing it are faked. `saved` counts the files that reached storage."""
    saved: list[str] = []
    monkeypatch.setattr(storage, "save_kb_document", lambda document_id, filename, data, tenant_id=None: saved.append(filename) or f"key/{document_id}")
    monkeypatch.setattr(storage, "delete_kb_document", lambda *a, **k: None)
    monkeypatch.setattr(vector_store, "upsert", lambda *a, **k: None)
    monkeypatch.setattr(vector_store, "delete_by_prefix", lambda *a, **k: None)
    monkeypatch.setattr(kb_router.tenant_folder, "assert_unique", lambda db, tenant_id: None)
    return saved


def _choose_managed(client, h):
    assert client.post(f"{URL}/managed", json={"accept": True}, headers=h["admin"]).status_code == 200


def _limits_table(maker):
    """The Super Admin's table (migration a4f1c8e2b937) as plain SQLite DDL: no Postgres defaults, no link to the tenants table."""
    with maker() as s:
        s.execute(
            text(
                "create table sa_kb_details (tenant_id varchar primary key, max_file_size_mb integer not null, max_number_of_files integer not null,"
                " status varchar not null, created_at datetime, updated_at datetime)"
            )
        )
        s.commit()


def _row(maker, *, status="enabled", size=20, files=10, tenant=DEFAULT_TENANT_ID):
    now = datetime.now(timezone.utc)
    with maker() as s:
        s.execute(
            text("insert into sa_kb_details (tenant_id, max_file_size_mb, max_number_of_files, status, created_at, updated_at) values (:t, :s, :f, :st, :n, :n)"),
            {"t": tenant.hex, "s": size, "f": files, "st": status, "n": now},
        )
        s.commit()


def _collection(maker, name="c", tenant=DEFAULT_TENANT_ID, **flags):
    with maker() as s:
        kb = KnowledgeBase(id=uuid.uuid4(), tenant_id=tenant, name=name, client="c", **flags)
        s.add(kb)
        s.commit()
        return kb.id


def _doc(maker, collection_id, status="indexed", tenant=DEFAULT_TENANT_ID):
    with maker() as s:
        s.add(KnowledgeDocument(id=uuid.uuid4(), tenant_id=tenant, collection_id=collection_id, filename="f.pdf", size_bytes=1, storage_url="k", status=status))
        s.commit()


def _upload(client, h, collection_id, file=CSV):
    return client.post(f"{KB}/{collection_id}/documents", files={"file": file}, headers=h["admin"])


def _limits(client, h):
    r = client.get("/api/kb/limits", headers=h["admin"])
    assert r.status_code == 200
    return r.json()


# ------------------------------------------------------------------------------- no permission


@pytest.mark.parametrize("status", [None, "disabled"])
def test_without_an_enabled_row_a_company_cannot_set_up_a_knowledge_base(env, stored, status):
    client, h, maker = env
    _limits_table(maker)
    if status:
        _row(maker, status=status)
    _choose_managed(client, h)
    cid = _collection(maker)
    for r in (client.post(KB, json={"name": "n", "client": "c"}, headers=h["admin"]), _upload(client, h, cid)):
        assert r.status_code == 409 and r.json()["detail"]["code"] == "kb_not_enabled"
    assert stored == []
    body = _limits(client, h)
    assert body["enabled"] is False and body["enforced"] is True and body["maxFileSizeMb"] == 20 and body["maxNumberOfFiles"] == 10


def test_what_a_company_already_has_stays_usable_when_it_is_not_enabled(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _choose_managed(client, h)
    cid = _collection(maker)
    _doc(maker, cid)
    assert client.get(KB, headers=h["admin"]).status_code == 200 and len(client.get(KB, headers=h["admin"]).json()["collections"]) == 1
    assert client.get(f"{KB}/{cid}", headers=h["admin"]).status_code == 200
    doc_id = client.get(f"{KB}/{cid}", headers=h["admin"]).json()["documents"][0]["id"]
    assert client.delete(f"/api/kb/documents/{doc_id}", headers=h["admin"]).status_code == 204  # deleting is allowed
    assert client.delete(f"{KB}/{cid}", headers=h["admin"]).status_code == 204


# ------------------------------------------------------------------------------- the two limits


def test_an_enabled_company_can_create_and_upload_within_its_limits(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _row(maker, size=5, files=5)
    _choose_managed(client, h)
    cid = client.post(KB, json={"name": "n", "client": "c"}, headers=h["admin"]).json()["id"]
    assert _upload(client, h, cid).status_code == 201 and stored == ["a.csv"]
    body = _limits(client, h)
    assert (body["enabled"], body["enforced"], body["maxFileSizeMb"], body["maxNumberOfFiles"], body["filesUsed"]) == (True, True, 5, 5, 1)


def test_a_file_over_the_company_limit_is_refused_with_that_limit(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _row(maker, size=5)
    _choose_managed(client, h)
    cid = _collection(maker)
    big = ("big.csv", b"a,b\n" + b"1,2\n" * (1_500_000), "text/csv")  # about 6 MB
    r = _upload(client, h, cid, big)
    assert r.status_code == 413 and "5 MB" in r.json()["detail"]
    assert stored == []  # nothing reached storage


def test_the_total_counts_across_every_collection_and_the_last_place_is_enforced(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _row(maker, files=5)
    _choose_managed(client, h)
    a, b = _collection(maker, "a"), _collection(maker, "b")
    for target in (a, a, a, b, b):
        assert _upload(client, h, target).status_code == 201
    assert _limits(client, h)["filesUsed"] == 5
    for target in (a, b):  # whichever collection, the sixth file is refused
        r = _upload(client, h, target)
        assert r.status_code == 409 and r.json()["detail"]["code"] == "kb_file_limit_reached" and "at most 5 files" in r.json()["detail"]["message"]
    assert len(stored) == 5  # the refused ones never reached storage
    with maker() as s:
        assert len(s.scalars(select(KnowledgeDocument)).all()) == 5  # and left no row behind


def test_deleting_a_file_frees_a_place(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _row(maker, files=5)
    _choose_managed(client, h)
    cid = _collection(maker)
    for _ in range(5):
        assert _upload(client, h, cid).status_code == 201
    assert _upload(client, h, cid).status_code == 409
    doc_id = client.get(f"{KB}/{cid}", headers=h["admin"]).json()["documents"][0]["id"]
    assert client.delete(f"/api/kb/documents/{doc_id}", headers=h["admin"]).status_code == 204
    assert _upload(client, h, cid).status_code == 201


def test_what_counts_toward_the_total(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _row(maker, files=15)
    _choose_managed(client, h)
    live = _collection(maker, "live")
    in_bin = _collection(maker, "bin", deleted_at=datetime.now(timezone.utc))
    purged = _collection(maker, "purged", deleted_at=datetime.now(timezone.utc), purged_at=datetime.now(timezone.utc))
    other = _collection(maker, "other", tenant=OTHER)
    _doc(maker, live)  # counts
    _doc(maker, live, status="indexing")  # counts (being indexed)
    _doc(maker, live, status="failed")  # a failed upload holds no usable file: does not count
    _doc(maker, in_bin)  # the recycle bin can be restored: counts
    _doc(maker, purged)  # deleted for good from the company's view: does not count
    _doc(maker, other, tenant=OTHER)  # another company: does not count
    assert _limits(client, h)["filesUsed"] == 3


def test_another_companys_row_is_not_used(env, stored):
    client, h, maker = env
    _limits_table(maker)
    _row(maker, files=5)
    _row(maker, files=15, size=25, tenant=OTHER)
    _choose_managed(client, h)
    body = _limits(client, h)
    assert body["maxNumberOfFiles"] == 5 and body["maxFileSizeMb"] == 20


# ------------------------------------------------------------------------------- an older database


def test_without_the_limits_table_nothing_is_enforced(env, stored):
    client, h, maker = env
    _choose_managed(client, h)
    cid = client.post(KB, json={"name": "n", "client": "c"}, headers=h["admin"]).json()["id"]
    for _ in range(12):  # more than any limit
        assert _upload(client, h, cid).status_code == 201
    body = _limits(client, h)
    assert body["enabled"] is True and body["enforced"] is False and body["maxNumberOfFiles"] is None and body["filesUsed"] == 12
