"""Phase B of the storage work (app/services/kb_restore.py): the name tag, finding what the company's own accounts still hold, Restore.

A company that leaves its own AWS and Pinecone for Managed Services loses our records and keys (nothing of its is deleted on its side).
When it comes back with the same accounts the app finds its collections again from the name tags, its files and its Pinecone records.
Runs the real routes on in-memory SQLite (fixtures of test_tenant_storage.py). The company's S3 bucket and Pinecone index are faked by
two dicts, so every test can say exactly what was written to them."""

import json
import uuid

import pytest
from sqlalchemy import event, select

from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument
from app.models.tenant import DEFAULT_TENANT_ID
from app.services import kb_restore, s3_storage, tenant_folder, tenant_storage, vector_store

from test_storage_switch import URL, _counts, _seed, audit_on, remote, _audit  # noqa: F401  (fixtures are used by name)
from test_tenant_storage import GOOD, _config, connected, env  # noqa: F401

KB = "/api/kb/collections"
FOLDER = tenant_folder.kb_folder(DEFAULT_TENANT_ID)


@pytest.fixture(autouse=True)
def _ids_on_sqlite():
    """Postgres makes the id (gen_random_uuid()); SQLite has no such function, so the create route needs one here."""

    def give_id(mapper, connection, target):
        if target.id is None:
            target.id = uuid.uuid4()

    event.listen(KnowledgeBase, "before_insert", give_id)
    yield
    event.remove(KnowledgeBase, "before_insert", give_id)


class Own:
    """The company's own bucket and Pinecone index, in memory. `writes` lists every change made to them."""

    def __init__(self):
        self.objects: dict[str, bytes] = {}
        self.namespaces: dict[str, list[str]] = {}
        self.writes: list[tuple] = []
        self.fail = False

    def add_file(self, document_id, name, size=10):
        key = f"{FOLDER}/files/{document_id}_{name}"
        self.objects[key] = b"x" * size
        return key

    def add_records(self, collection_id, document_ids):
        self.namespaces[str(collection_id)] = [f"{d}#{i}" for d in document_ids for i in range(2)]


@pytest.fixture()
def own(monkeypatch):
    store = Own()

    def put(key, data, *, tenant_id=None, content_type=""):
        store.writes.append(("put", key))
        store.objects[key] = data

    def get(key, *, tenant_id=None):
        if store.fail:
            raise RuntimeError("AWS is down")
        return store.objects.get(key)

    def listing(prefix, *, tenant_id=None):
        if store.fail:
            raise RuntimeError("AWS is down")
        return [(k, len(v)) for k, v in store.objects.items() if k.startswith(prefix)]

    def delete(key, *, tenant_id=None, strict=False):
        store.writes.append(("delete", key))
        store.objects.pop(key, None)

    def list_ids(namespace, tenant_id=None, prefix=None):
        return list(store.namespaces.get(str(namespace), []))

    monkeypatch.setattr(s3_storage, "put_kb_bytes", put)
    monkeypatch.setattr(s3_storage, "get_kb_bytes", get)
    monkeypatch.setattr(s3_storage, "list_kb_objects", listing)
    monkeypatch.setattr(s3_storage, "delete_kb_object", delete)
    monkeypatch.setattr(vector_store, "list_ids", list_ids)
    return store


def _own_accounts(client, h):
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200


def _managed(client, h):
    assert client.post(f"{URL}/managed", json={"accept": True}, headers=h["admin"]).status_code == 200


def _make(client, h, name):
    r = client.post(KB, json={"name": name, "client": "c"}, headers=h["admin"])
    assert r.status_code == 201
    return r.json()["id"]


def _tags(own):
    return {k.rsplit("/", 1)[-1][:-5]: json.loads(v) for k, v in own.objects.items() if "/collections/" in k}


def _scan(client, h):
    r = client.get(f"{URL}/restore-scan", headers=h["admin"])
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------------------- the name tag


def test_a_collection_made_on_own_accounts_gets_a_name_tag_in_the_companys_bucket(env, connected, own):
    client, h, _ = env
    _own_accounts(client, h)
    cid = _make(client, h, "Customer Support")
    tags = _tags(own)
    assert list(tags) == [cid] and tags[cid]["name"] == "Customer Support" and tags[cid]["deletedAt"] is None
    assert own.writes and all(key.startswith(f"{FOLDER}/collections/") for _, key in own.writes)
    assert set(tags[cid]) == {"version", "id", "name", "client", "createdAt", "deletedAt"}  # no key, no file content


def test_nothing_is_written_to_a_bucket_while_the_company_is_on_managed_services(env, connected, own):
    client, h, _ = env
    assert client.post(f"{URL}/managed", json={"accept": True}, headers=h["admin"]).status_code == 200
    _make(client, h, "Customer Support")
    assert own.writes == [] and own.objects == {}


def test_the_recycle_bin_and_restore_update_the_tag_and_purge_removes_it(env, connected, own):
    client, h, _ = env
    _own_accounts(client, h)
    cid = _make(client, h, "Customer Support")
    assert client.delete(f"{KB}/{cid}", headers=h["admin"]).status_code == 204
    assert _tags(own)[cid]["deletedAt"] is not None
    assert client.post(f"{KB}/{cid}/restore", headers=h["admin"]).status_code == 200
    assert _tags(own)[cid]["deletedAt"] is None
    assert client.delete(f"{KB}/{cid}", headers=h["admin"]).status_code == 204
    assert client.delete(f"{KB}/{cid}/purge", headers=h["admin"]).status_code == 204
    assert _tags(own) == {}


def test_a_failing_bucket_never_stops_a_collection_from_being_made(env, connected, own, monkeypatch):
    client, h, _ = env
    _own_accounts(client, h)
    monkeypatch.setattr(s3_storage, "put_kb_bytes", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("AWS is down")))
    assert client.post(KB, json={"name": "Still made", "client": "c"}, headers=h["admin"]).status_code == 201


# ------------------------------------------------------------------------------- scan and restore


def _company_leaves_and_returns(client, h, own, docs=2):
    """Own accounts with one collection and `docs` files, then Managed (our rows go), then the same own accounts again."""
    _own_accounts(client, h)
    cid = _make(client, h, "Customer Support")
    ids = [uuid.uuid4() for _ in range(docs)]
    for n, d in enumerate(ids):
        own.add_file(d, f"policy{n}.pdf", size=100 + n)
    own.add_records(cid, ids)
    _managed(client, h)
    _own_accounts(client, h)
    return cid, ids


def test_leaving_for_managed_deletes_nothing_on_their_side_and_returning_finds_it_all(env, connected, own):
    client, h, maker = env
    _own_accounts(client, h)
    cid = _make(client, h, "Customer Support")
    ids = [uuid.uuid4(), uuid.uuid4()]
    for n, d in enumerate(ids):
        own.add_file(d, f"policy{n}.pdf", size=100 + n)
    own.add_records(cid, ids)
    before = (dict(own.objects), {k: list(v) for k, v in own.namespaces.items()})
    own.writes.clear()

    _managed(client, h)
    assert _counts(maker) == (0, 0, 0)  # our rows are gone
    assert (own.objects, own.namespaces) == before and own.writes == []  # nothing of theirs was touched

    _own_accounts(client, h)
    found = _scan(client, h)
    assert (found["collections"], found["documents"], found["unmatchedFiles"]) == (1, 2, 0)
    assert found["items"] == [{"id": cid, "name": "Customer Support", "documents": 2}]
    assert own.writes == []  # the scan only reads

    done = client.post(f"{URL}/restore", headers=h["admin"])
    assert done.status_code == 200 and done.json() == {"collections": 1, "documents": 2}
    assert own.writes == []  # restoring writes our rows only
    assert _counts(maker) == (1, 2, 0)  # no agent link comes back
    with maker() as s:
        kb = s.scalar(select(KnowledgeBase))
        assert str(kb.id) == cid and kb.name == "Customer Support" and kb.tenant_id == DEFAULT_TENANT_ID
        docs = {d.filename: d for d in s.scalars(select(KnowledgeDocument)).all()}
        assert set(docs) == {"policy0.pdf", "policy1.pdf"} and docs["policy1.pdf"].size_bytes == 101
        assert all(d.status == "indexed" and d.storage_url.startswith(f"{FOLDER}/files/") and str(d.collection_id) == cid for d in docs.values())
    assert [r.details for r in _audit(maker, "storage.restored")] == [{"collections": 1, "documents": 2}]

    assert _scan(client, h)["collections"] == 0  # nothing left to restore
    again = client.post(f"{URL}/restore", headers=h["admin"])
    assert again.json() == {"collections": 0, "documents": 0} and _counts(maker) == (1, 2, 0)  # safe to run twice


def test_a_collection_in_the_recycle_bin_comes_back_in_the_recycle_bin(env, connected, own):
    client, h, maker = env
    _own_accounts(client, h)
    cid = _make(client, h, "Old")
    assert client.delete(f"{KB}/{cid}", headers=h["admin"]).status_code == 204
    _managed(client, h)
    _own_accounts(client, h)
    assert client.post(f"{URL}/restore", headers=h["admin"]).json()["collections"] == 1
    with maker() as s:
        assert s.scalar(select(KnowledgeBase)).deleted_at is not None


def test_a_purged_collection_does_not_come_back(env, connected, own):
    client, h, _ = env
    _own_accounts(client, h)
    cid = _make(client, h, "Gone")
    client.delete(f"{KB}/{cid}", headers=h["admin"])
    client.delete(f"{KB}/{cid}/purge", headers=h["admin"])
    _managed(client, h)
    _own_accounts(client, h)
    assert _scan(client, h)["collections"] == 0


def test_only_what_is_ours_is_taken_and_only_for_this_company(env, connected, own):
    client, h, _ = env
    _own_accounts(client, h)
    good, other = uuid.uuid4(), uuid.uuid4()
    doc = uuid.uuid4()
    own.add_file(doc, "a.pdf")
    own.add_records(good, [doc])
    own.objects[f"{FOLDER}/collections/{good}.json"] = json.dumps({"id": str(good), "name": "Mine", "client": "c"}).encode()
    own.objects[f"{FOLDER}/collections/{other}.json"] = json.dumps({"id": str(good), "name": "Id does not match the file name"}).encode()  # refused
    own.objects[f"{FOLDER}/collections/not-a-uuid.json"] = b"{}"  # refused
    own.objects[f"{FOLDER}/collections/{uuid.uuid4()}.json"] = b"not json"  # refused
    own.objects[f"{FOLDER}/files/readme.txt"] = b"x"  # not <document id>_<name>
    own.objects[f"{FOLDER}/files/"] = b""  # the empty folder marker
    own.objects[f"voiceai-kb-documents/tenant_zzzzzz/collections/{uuid.uuid4()}.json"] = json.dumps({"id": "x", "name": "Another company"}).encode()
    stray = uuid.uuid4()
    own.add_file(stray, "nobody-points-here.pdf")
    found = _scan(client, h)
    assert [i["name"] for i in found["items"]] == ["Mine"] and found["documents"] == 1
    assert found["unmatchedFiles"] == 1  # the stray file is counted, never restored


def test_the_scan_and_restore_are_only_for_own_accounts_and_only_for_an_admin(env, connected, own):
    client, h, _ = env
    assert client.get(f"{URL}/restore-scan", headers=h["admin"]).status_code == 409  # nothing chosen yet
    _managed(client, h)
    assert client.get(f"{URL}/restore-scan", headers=h["admin"]).status_code == 409
    assert client.post(f"{URL}/restore", headers=h["admin"]).status_code == 409
    _own_accounts(client, h)
    assert client.get(f"{URL}/restore-scan", headers=h["ann"]).status_code == 403
    assert client.post(f"{URL}/restore", headers=h["ann"]).status_code == 403


def test_an_unreadable_bucket_is_a_plain_502_and_nothing_is_written(env, connected, own):
    client, h, maker = env
    _own_accounts(client, h)
    own.fail = True
    r = client.get(f"{URL}/restore-scan", headers=h["admin"])
    assert r.status_code == 502 and "is down" not in r.text and "RuntimeError" not in r.text  # the plain message, not the internal error
    assert client.post(f"{URL}/restore", headers=h["admin"]).status_code == 502
    assert _counts(maker) == (0, 0, 0)


def test_restoring_adds_the_missing_documents_to_a_collection_the_app_already_has(env, connected, own):
    client, h, maker = env
    _own_accounts(client, h)
    cid = _make(client, h, "Customer Support")
    have, missing = uuid.uuid4(), uuid.uuid4()
    own.add_file(have, "have.pdf")
    own.add_file(missing, "missing.pdf")
    own.add_records(cid, [have, missing])
    with maker() as s:
        s.add(KnowledgeDocument(id=have, tenant_id=DEFAULT_TENANT_ID, collection_id=uuid.UUID(cid), filename="have.pdf", size_bytes=10, storage_url="k", status="indexed"))
        s.commit()
    assert _scan(client, h)["documents"] == 1
    assert client.post(f"{URL}/restore", headers=h["admin"]).json() == {"collections": 0, "documents": 1}
    assert _counts(maker)[:2] == (1, 2)
