"""Step 3 of the storage work: every company's Knowledge Base files live in `voiceai-kb-documents/tenant_<last 6 of the company id>/files/`
(and `images/`, kept ready for later) inside the bucket, the platform's or the company's own.

  * the key and the folder name; the folders are created when missing (the `voiceai-kb-documents/` folder too, by the first object);
  * the flat old keys, the top-of-bucket keys of commit c629af8 and the new ones all delete, and a key in another company's folder never does;
  * six characters can clash: a clash refuses the upload to our shared bucket, and the folder sweep is skipped;
  * leaving our storage empties the company's folder (orphans and folder markers too).

AWS is faked; nothing leaves the machine."""

import uuid
from unittest.mock import MagicMock

import pytest
from sqlalchemy import select

from app.config import settings
from app.models.knowledge import KnowledgeBase, KnowledgeDocument
from app.models.tenant import DEFAULT_TENANT_ID, Tenant
from app.models.tenant_storage import TenantStorageSettings
from app.services import s3_storage, storage, storage_choice, storage_switch, tenant_folder, tenant_storage, vector_store

from test_storage_switch import URL, _choose_managed, _counts, _seed, audit_on, remote  # noqa: F401  (fixtures are used by name)
from test_tenant_storage import GOOD, OTHER, _config, connected, env  # noqa: F401  (_config sets JWT_SECRET, which CI has no .env for)


def _clash_with(tenant_id, name="Clash Ltd"):
    """A second company whose id ends with the same six characters."""
    return Tenant(id=uuid.UUID(hex=uuid.uuid4().hex[:26] + tenant_id.hex[-6:]), name=name, slug=name.lower().replace(" ", "-"), status="active")


# ------------------------------------------------------------------------------- the key and the folder


def test_the_folder_is_tenant_plus_the_last_six_characters_of_the_company_id():
    tid = uuid.UUID("5b27a0e0-f2bb-4843-b2a1-a66364e9f153")
    assert tenant_folder.folder_name(tid) == "tenant_e9f153"


def test_a_documents_key_is_in_the_companys_files_folder_and_the_name_cannot_climb_out():
    tid, doc = uuid.UUID("5b27a0e0-f2bb-4843-b2a1-a66364e9f153"), uuid.uuid4()
    assert s3_storage.kb_document_object_key(doc, "a/b\\c.pdf", tid) == f"voiceai-kb-documents/tenant_e9f153/files/{doc}_a_b_c.pdf"
    # Without a company (not expected from the app) the old shared prefix is used, which still deletes.
    assert s3_storage.kb_document_object_key(doc, "a.pdf") == f"{settings.s3_kb_documents_prefix}/{doc}_a.pdf"


def test_save_kb_document_puts_the_file_in_the_company_folder_of_the_platform_bucket(monkeypatch):
    tid, doc = uuid.uuid4(), uuid.uuid4()
    client = MagicMock()
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda t=None: None)
    monkeypatch.setattr(settings, "s3_bucket", "platform-bucket")
    key = storage.save_kb_document(doc, "a.pdf", b"x", tenant_id=tid)
    assert key == f"voiceai-kb-documents/tenant_{tid.hex[-6:]}/files/{doc}_a.pdf"
    client.put_object.assert_any_call(Bucket="platform-bucket", Key=key, Body=b"x")


# ------------------------------------------------------------------------------- the folders are created


@pytest.fixture()
def fake_bucket(monkeypatch):
    """A platform bucket client that knows which keys exist."""
    keys = set()
    client = MagicMock()

    def head(Bucket, Key):
        if Key not in keys:
            raise KeyError("404")
        return {}

    def put(Bucket, Key, Body):
        keys.add(Key)

    client.head_object.side_effect = head
    client.put_object.side_effect = put
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    monkeypatch.setattr(settings, "s3_bucket", "platform-bucket")
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda t=None: None)
    s3_storage._folders_made.clear()
    yield client, keys
    s3_storage._folders_made.clear()


def test_files_and_images_folders_are_created_once_when_missing(fake_bucket):
    client, keys = fake_bucket
    tid = uuid.uuid4()
    s3_storage.ensure_tenant_folders(tid)
    folder = f"voiceai-kb-documents/tenant_{tid.hex[-6:]}"
    assert keys == {f"{folder}/files/", f"{folder}/images/"}
    calls = client.put_object.call_count
    s3_storage.ensure_tenant_folders(tid)  # remembered by this process: no more requests
    assert client.put_object.call_count == calls and client.head_object.call_count == 2


def test_existing_folders_are_not_created_again(fake_bucket):
    client, keys = fake_bucket
    tid = uuid.uuid4()
    folder = f"voiceai-kb-documents/tenant_{tid.hex[-6:]}"
    keys.update({f"{folder}/files/", f"{folder}/images/"})
    s3_storage.ensure_tenant_folders(tid)
    client.put_object.assert_not_called()


def test_a_folder_failure_never_fails_the_upload(fake_bucket):
    client, _ = fake_bucket
    client.put_object.side_effect = RuntimeError("denied")
    s3_storage.ensure_tenant_folders(uuid.uuid4())  # logged, not raised


def test_a_company_with_its_own_bucket_gets_the_same_layout_there(monkeypatch):
    tid = uuid.uuid4()
    own = MagicMock()
    own.head_object.side_effect = KeyError("404")
    custom = tenant_storage.CustomStorage(
        aws_access_key_id="a", aws_secret_access_key="b", aws_region="ap-south-1", s3_bucket="their-bucket",
        pinecone_api_key="c", pinecone_host="h.svc.pinecone.io", pinecone_index_name="i", pinecone_namespace=None,
    )
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda t=None: custom)
    monkeypatch.setattr(tenant_storage, "_s3_client", lambda cfg: own)
    s3_storage._folders_made.clear()
    key = storage.save_kb_document(uuid.uuid4(), "a.pdf", b"x", tenant_id=tid)
    folder = f"voiceai-kb-documents/tenant_{tid.hex[-6:]}"
    assert key.startswith(f"{folder}/files/")
    sent = {c.kwargs["Key"] for c in own.put_object.call_args_list}
    assert {f"{folder}/files/", f"{folder}/images/", key} == sent
    assert all(c.kwargs["Bucket"] == "their-bucket" for c in own.put_object.call_args_list)
    s3_storage._folders_made.clear()


# ------------------------------------------------------------------------------- delete routing


def test_old_and_new_keys_both_delete_and_another_companys_folder_never_does(monkeypatch):
    tid, other = uuid.uuid4(), uuid.uuid4()
    calls = []
    monkeypatch.setattr(s3_storage, "delete_kb_object", lambda key, tenant_id=None, strict=False: calls.append(key))
    old = f"{settings.s3_kb_documents_prefix}/{uuid.uuid4()}_a.pdf"  # the flat first layout
    root = f"tenant_{tid.hex[-6:]}/files/{uuid.uuid4()}_a.pdf"  # commit c629af8: top of the bucket
    new = f"voiceai-kb-documents/tenant_{tid.hex[-6:]}/files/{uuid.uuid4()}_a.pdf"
    foreign = f"voiceai-kb-documents/tenant_{other.hex[-6:]}/files/{uuid.uuid4()}_a.pdf"
    foreign_root = f"tenant_{other.hex[-6:]}/files/{uuid.uuid4()}_a.pdf"
    storage.delete_kb_document(old, tenant_id=tid)
    storage.delete_kb_document(root, tenant_id=tid)
    storage.delete_kb_document(new, tenant_id=tid)
    assert calls == [old, root, new]
    for key in (foreign, foreign_root):
        storage.delete_kb_document(key, tenant_id=tid)  # refused, logged
    storage.delete_kb_document(new, tenant_id=None)  # no company named: refused
    assert calls == [old, root, new]
    with pytest.raises(PermissionError):
        storage.delete_kb_document(foreign, tenant_id=tid, strict=True)
    with pytest.raises(PermissionError):
        storage.delete_kb_document(foreign_root, tenant_id=tid, strict=True)


def test_the_owner_folder_is_read_from_all_three_key_shapes():
    doc = uuid.uuid4()
    assert tenant_folder.owner_folder_of_key(f"voiceai-kb-documents/tenant_a1b2c3/files/{doc}_a.pdf") == "tenant_a1b2c3"
    assert tenant_folder.owner_folder_of_key(f"voiceai-kb-documents/tenant_a1b2c3/images/{doc}_a.png") == "tenant_a1b2c3"
    assert tenant_folder.owner_folder_of_key(f"tenant_a1b2c3/files/{doc}_a.pdf") == "tenant_a1b2c3"
    assert tenant_folder.owner_folder_of_key(f"voiceai-kb-documents/{doc}_a.pdf") is None  # the flat first layout has no owner
    assert tenant_folder.owner_folder_of_key("voiceai-kb-documents/tenant_a1b2c3/other/x.pdf") is None
    assert tenant_folder.owner_folder_of_key("some-other-prefix/tenant_a1b2c3/files/x.pdf") is None
    assert tenant_folder.owner_folder_of_key("") is None


def test_the_knowledge_base_folder_name_comes_from_the_setting(monkeypatch):
    tid, doc = uuid.UUID("5b27a0e0-f2bb-4843-b2a1-a66364e9f153"), uuid.uuid4()
    monkeypatch.setattr(settings, "s3_kb_documents_prefix", "kb-files")
    assert s3_storage.kb_document_object_key(doc, "a.pdf", tid) == f"kb-files/tenant_e9f153/files/{doc}_a.pdf"
    assert tenant_folder.owner_folder_of_key(f"kb-files/tenant_e9f153/files/{doc}_a.pdf") == "tenant_e9f153"
    assert tenant_folder.owner_folder_of_key(f"voiceai-kb-documents/tenant_e9f153/files/{doc}_a.pdf") is None


# ------------------------------------------------------------------------------- the 6 character clash


def test_a_clash_is_found_only_when_another_company_ends_the_same_way(env):
    _, _, maker = env
    with maker() as s:
        assert tenant_folder.clashes(s, DEFAULT_TENANT_ID) is False
        tenant_folder.assert_unique(s, DEFAULT_TENANT_ID)
        s.add(_clash_with(DEFAULT_TENANT_ID))
        s.commit()
        assert tenant_folder.clashes(s, DEFAULT_TENANT_ID) is True
        assert tenant_folder.clashes(s, OTHER) is False
        with pytest.raises(tenant_folder.TenantFolderClash):
            tenant_folder.assert_unique(s, DEFAULT_TENANT_ID)


def _post_file(client, headers, collection_id, name="a.exe"):
    return client.post(f"/api/kb/collections/{collection_id}/documents", files={"file": (name, b"data", "application/octet-stream")}, headers=headers)


def test_an_upload_to_our_bucket_is_refused_on_a_clash_and_nothing_is_stored(env, remote):
    client, h, maker = env
    _choose_managed(client, h)
    (cid,) = _seed(maker, docs_each=0)
    with maker() as s:
        s.add(_clash_with(DEFAULT_TENANT_ID))
        s.commit()
    r = _post_file(client, h["admin"], cid)
    assert r.status_code == 503 and "Contact Hi & Hello support" in r.json()["detail"]
    assert _counts(maker)[1] == 0  # no document row, no file


def test_an_upload_without_a_clash_goes_on(env, remote):
    client, h, maker = env
    _choose_managed(client, h)
    (cid,) = _seed(maker, docs_each=0)
    assert _post_file(client, h["admin"], cid).status_code == 415  # past the folder check, stopped by the file type


def test_a_company_with_its_own_bucket_is_not_blocked_by_a_clash(env, connected, remote):
    client, h, maker = env
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    (cid,) = _seed(maker, docs_each=0)
    with maker() as s:
        s.add(_clash_with(DEFAULT_TENANT_ID))
        s.commit()
    assert _post_file(client, h["admin"], cid).status_code == 415


# ------------------------------------------------------------------------------- emptying the folder


def _paged_client(pages, errors=None):
    client = MagicMock()
    client.get_paginator.return_value.paginate.return_value = pages
    client.delete_objects.return_value = {"Errors": errors} if errors else {}
    return client


def test_delete_tenant_folder_deletes_everything_under_the_companys_prefixes(monkeypatch):
    tid = uuid.uuid4()
    client = _paged_client([{"Contents": [{"Key": "a"}, {"Key": "b"}]}, {}, {"Contents": [{"Key": "c"}]}])
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    monkeypatch.setattr(settings, "s3_bucket", "platform-bucket")
    # The same fake pages are returned for each of the three prefixes, so each sweep deletes 3.
    assert s3_storage.delete_tenant_folder(tid) == 9
    prefixes = [c.kwargs["Prefix"] for c in client.get_paginator.return_value.paginate.call_args_list]
    six = tid.hex[-6:]
    # files/ and images/ of the new folder, then the c629af8 one. Never the folder itself: call recordings sit directly in it.
    assert prefixes == [f"voiceai-kb-documents/tenant_{six}/files/", f"voiceai-kb-documents/tenant_{six}/images/", f"tenant_{six}/"]
    assert f"voiceai-kb-documents/tenant_{six}/" not in prefixes
    assert client.delete_objects.call_count == 6
    assert all(p.startswith(("voiceai-kb-documents/tenant_", "tenant_")) and p.endswith("/") for p in prefixes)


def test_delete_tenant_folder_raises_when_s3_refuses_any_object(monkeypatch):
    client = _paged_client([{"Contents": [{"Key": "a"}]}], errors=[{"Key": "a", "Code": "AccessDenied"}])
    monkeypatch.setattr(s3_storage, "_client", lambda: client)
    with pytest.raises(RuntimeError):
        s3_storage.delete_tenant_folder(uuid.uuid4())


def test_the_sweep_is_skipped_without_platform_s3_and_on_a_clash(env, monkeypatch):
    _, _, maker = env
    swept = []
    monkeypatch.setattr(s3_storage, "delete_tenant_folder", lambda t: swept.append(t) or 1)
    monkeypatch.setattr(s3_storage, "is_configured", lambda: False)
    with maker() as s:
        assert storage_switch.sweep_platform_folder(s, DEFAULT_TENANT_ID) == 0
        monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
        s.add(_clash_with(DEFAULT_TENANT_ID))
        s.commit()
        assert storage_switch.sweep_platform_folder(s, DEFAULT_TENANT_ID) == 0  # would delete the other company's files
    assert swept == []


def test_the_wipe_empties_the_companys_folder_last(env, connected, remote, monkeypatch):
    client, h, maker = env
    _choose_managed(client, h)
    _seed(maker)
    order = []
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    monkeypatch.setattr(s3_storage, "delete_tenant_folder", lambda t: order.append(("sweep", t)) or 0)
    monkeypatch.setattr(vector_store, "delete_namespace", lambda ns, tenant_id=None: order.append(("vectors", ns)))
    assert client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"]).status_code == 200
    assert [kind for kind, _ in order] == ["vectors", "sweep"] and order[-1][1] == DEFAULT_TENANT_ID


def test_leaving_our_storage_empties_the_folder_even_with_no_collection_left(env, connected, remote, monkeypatch):
    client, h, maker = env
    _choose_managed(client, h)
    swept = []
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    monkeypatch.setattr(s3_storage, "delete_tenant_folder", lambda t: swept.append(t) or 0)
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    assert swept == [DEFAULT_TENANT_ID]


def test_a_sweep_failure_stops_the_switch(env, connected, remote, monkeypatch):
    client, h, maker = env
    _choose_managed(client, h)

    def boom(t):
        raise RuntimeError("s3 down")

    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    monkeypatch.setattr(s3_storage, "delete_tenant_folder", boom)
    r = client.put(f"{URL}/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 502 and "Nothing was switched" in r.json()["detail"]
    with maker() as s:
        assert storage_choice.get_choice(s, DEFAULT_TENANT_ID).value == "managed"
        assert s.scalar(select(TenantStorageSettings).where(TenantStorageSettings.secrets_enc.is_not(None))) is None


def test_saving_new_keys_for_the_same_place_does_not_touch_the_folder(env, connected, remote, monkeypatch):
    client, h, maker = env
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    swept = []
    monkeypatch.setattr(s3_storage, "is_configured", lambda: True)
    monkeypatch.setattr(s3_storage, "delete_tenant_folder", lambda t: swept.append(t) or 0)
    assert client.put(f"{URL}/custom", json={**GOOD, "aws_secret_access_key": "SECRETVALUE-rotated-0003"}, headers=h["admin"]).status_code == 200
    assert swept == []
