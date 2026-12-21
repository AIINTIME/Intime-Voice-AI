"""Settings > Database Setup: a tenant's own AWS S3 bucket and Pinecone index for Knowledge Base files and search.

Proves: Admin only, not chosen until an Admin chooses, the choice is a flag on the consents table, secrets stored encrypted with the
company's own key (PII_ENCRYPTION_MASTER_KEY) and never returned, a failed connection test saves nothing,
consent is recorded, tenants stay apart, a tenant on its own storage never falls back to the platform's, and the
Knowledge Base code really goes to the tenant's bucket and index. AWS and Pinecone are faked, nothing leaves the machine."""

import os
import uuid
from unittest.mock import MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from sqlalchemy.dialects.postgresql import UUID as PG_UUID  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import Column, DefaultClause, MetaData, Table, create_engine, select, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, UserPageAccess  # noqa: E402
from app.models.access import TenantPageAccess  # noqa: E402
from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.tenant_storage import TenantStorageSettings  # noqa: E402
from app.models.user import AuthIdentity, Consent, RefreshToken, User  # noqa: E402
from app.routers import organization_storage  # noqa: E402
from app.services import auth as svc  # noqa: E402
from app.services import s3_storage, storage, storage_choice, tenant_storage, vector_store  # noqa: E402
from app.services.tenant_storage import CheckResult, CustomStorage, TenantStorageError  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()

GOOD = {
    "aws_access_key_id": "AKIATESTKEY123456",
    "aws_secret_access_key": "SECRETVALUE-aws-0001",
    "aws_region": "ap-south-1",
    "s3_bucket": "sharma-kb-files",
    "pinecone_api_key": "pcsk_SECRETVALUE-pine-0002",
    "pinecone_host": "sharma-abc123.svc.aped-1234.pinecone.io",
    "pinecone_index_name": "sharma-kb",
    "pinecone_namespace": "hh",
}
SECRET_VALUES = (GOOD["aws_access_key_id"], GOOD["aws_secret_access_key"], GOOD["pinecone_api_key"])
OK = CheckResult(True, "Connected.")


@pytest.fixture(autouse=True)
def _config(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    monkeypatch.setattr(settings, "pii_encryption_master_key", "test-master-key-for-storage-tests")
    tenant_storage.invalidate()
    yield
    tenant_storage.invalidate()


@pytest.fixture()
def env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    Table("agents", md, Column("id", PG_UUID(as_uuid=True), primary_key=True))  # only so the agent links can point at something
    tables = (
        Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__, ResourceAssignment.__table__,
        AuthIdentity.__table__, RefreshToken.__table__, TenantStorageSettings.__table__, Consent.__table__,
        KnowledgeBase.__table__, KnowledgeDocument.__table__, AgentKnowledgeBase.__table__,
    )
    for table in tables:
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    maker = sessionmaker(bind=engine)

    with maker() as s:
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Intime IT Services", slug="intime-it-services", status="active"))
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme-corp", status="active"))
        s.commit()
        admin = svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        ann = svc.create_password_user(s, email="ann@x.com", name="Ann", password=PW, tenant_id=DEFAULT_TENANT_ID)
        boss2 = svc.create_password_user(s, email="boss@acme.com", name="Boss", password=PW, role="admin", tenant_id=OTHER)
        s.commit()
        for person in (admin, boss2):  # an Admin who got past the agreement has a consent row; the choice is written onto it
            s.add(Consent(user_id=person.id, tenant_id=person.tenant_id, version="2026-11-07", action="accepted", email=person.email))
        s.commit()
        tokens = {n: svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("ann", ann), ("boss2", boss2))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    monkeypatch.setattr(tenant_storage, "SessionLocal", maker)  # the worker-style lookup reads the same test database
    yield TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture()
def connected(monkeypatch):
    monkeypatch.setattr(tenant_storage, "check_aws", lambda cfg: OK)
    monkeypatch.setattr(tenant_storage, "check_pinecone", lambda cfg: OK)


# ---------------------------------------------------------------- who may use it, and the switch

def test_only_an_admin_may_use_every_route(env):
    client, h, _ = env
    assert client.get("/api/organization/storage", headers=h["ann"]).status_code == 403
    assert client.post("/api/organization/storage/test", json=GOOD, headers=h["ann"]).status_code == 403
    assert client.put("/api/organization/storage/custom", json=GOOD, headers=h["ann"]).status_code == 403
    assert client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["ann"]).status_code == 403
    assert client.get("/api/organization/storage").status_code in (401, 403)


def test_nothing_is_chosen_at_first_and_the_routes_work_without_any_server_switch(env):
    client, h, maker = env
    body = client.get("/api/organization/storage", headers=h["admin"]).json()
    assert body["mode"] is None and body["consent"] is None and "enabled" not in body
    assert not hasattr(settings, "tenant_storage_enabled")  # there is no server switch any more
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)) is None
        assert s.scalars(select(Consent.storage_consent).where(Consent.tenant_id == DEFAULT_TENANT_ID)).all() == [None]  # NULL = not chosen


# ---------------------------------------------------------------- validation

@pytest.mark.parametrize(
    "change",
    [
        {"aws_region": "mumbai"},
        {"s3_bucket": "Bad_Bucket"},
        {"pinecone_host": "internal.example.com"},
        {"pinecone_host": "http://169.254.169.254/latest"},
        {"pinecone_host": "evil.pinecone.io.attacker.com"},
        {"pinecone_index_name": "UPPER CASE"},
        {"pinecone_namespace": "has space"},
        {"aws_secret_access_key": ""},
        {"pinecone_api_key": ""},
    ],
)
def test_bad_or_missing_values_are_refused_before_any_connection(env, monkeypatch, change):
    client, h, maker = env
    called = MagicMock()
    monkeypatch.setattr(tenant_storage, "check_aws", called)
    monkeypatch.setattr(tenant_storage, "check_pinecone", called)
    r = client.put("/api/organization/storage/custom", json={**GOOD, **change}, headers=h["admin"])
    assert r.status_code == 422
    called.assert_not_called()
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)) is None


def test_the_pinecone_host_may_be_pasted_with_https(env, connected):
    client, h, _ = env
    r = client.put("/api/organization/storage/custom", json={**GOOD, "pinecone_host": "https://Sharma-ABC123.svc.aped-1234.pinecone.io/"}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["pineconeHost"] == GOOD["pinecone_host"]


# ---------------------------------------------------------------- test button and save

def test_test_button_reports_each_service_and_saves_nothing(env, monkeypatch):
    client, h, maker = env
    monkeypatch.setattr(tenant_storage, "check_aws", lambda cfg: CheckResult(False, "The AWS secret access key does not match the access key ID."))
    monkeypatch.setattr(tenant_storage, "check_pinecone", lambda cfg: OK)
    r = client.post("/api/organization/storage/test", json=GOOD, headers=h["admin"])
    assert r.status_code == 200
    assert r.json() == {
        "aws": {"ok": False, "message": "The AWS secret access key does not match the access key ID."},
        "pinecone": {"ok": True, "message": "Connected."},
    }
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)) is None


def test_a_failed_connection_saves_nothing_and_says_why(env, monkeypatch):
    client, h, maker = env
    monkeypatch.setattr(tenant_storage, "check_aws", lambda cfg: OK)
    monkeypatch.setattr(tenant_storage, "check_pinecone", lambda cfg: CheckResult(False, "Pinecone rejected this API key."))
    r = client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 422
    assert "Not saved" in r.json()["detail"] and "Pinecone rejected this API key." in r.json()["detail"]
    for secret in SECRET_VALUES:
        assert secret not in r.text
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)) is None


def test_save_encrypts_the_secrets_and_never_returns_them(env, connected):
    client, h, maker = env
    r = client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "custom" and body["s3Bucket"] == "sharma-kb-files" and body["pineconeNamespace"] == "hh"
    assert body["secretFieldsSet"] == ["aws_access_key_id", "aws_secret_access_key", "pinecone_api_key"]
    again = client.get("/api/organization/storage", headers=h["admin"])
    for response in (r, again):
        for secret in SECRET_VALUES:
            assert secret not in response.text
    with maker() as s:
        row = s.scalar(select(TenantStorageSettings))
        assert row.tenant_id == DEFAULT_TENANT_ID and row.secrets_enc
        for secret in SECRET_VALUES:
            assert secret not in row.secrets_enc and secret not in str(row.__dict__)
        assert tenant_storage.decrypt_secrets(DEFAULT_TENANT_ID, row.secrets_enc)["pinecone_api_key"] == GOOD["pinecone_api_key"]


def test_blank_secrets_keep_the_saved_ones(env, connected):
    client, h, maker = env
    assert client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"]).status_code == 200
    edit = {**GOOD, "aws_access_key_id": "", "aws_secret_access_key": "", "pinecone_api_key": "", "pinecone_namespace": "renamed"}
    assert client.put("/api/organization/storage/custom", json=edit, headers=h["admin"]).status_code == 200
    with maker() as s:
        row = s.scalar(select(TenantStorageSettings))
        saved = tenant_storage.decrypt_secrets(DEFAULT_TENANT_ID, row.secrets_enc)
        assert saved["aws_secret_access_key"] == GOOD["aws_secret_access_key"] and row.pinecone_namespace == "renamed"


# ---------------------------------------------------------------- tenants stay apart

def test_two_tenants_have_their_own_settings(env, connected):
    client, h, _ = env
    assert client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"]).status_code == 200
    assert client.get("/api/organization/storage", headers=h["boss2"]).json()["mode"] is None
    other = {**GOOD, "s3_bucket": "acme-files", "pinecone_index_name": "acme-kb"}
    assert client.put("/api/organization/storage/custom", json=other, headers=h["boss2"]).status_code == 200
    assert client.get("/api/organization/storage", headers=h["admin"]).json()["s3Bucket"] == "sharma-kb-files"
    assert client.get("/api/organization/storage", headers=h["boss2"]).json()["s3Bucket"] == "acme-files"
    assert tenant_storage.get_custom_storage(DEFAULT_TENANT_ID).s3_bucket == "sharma-kb-files"
    assert tenant_storage.get_custom_storage(OTHER).s3_bucket == "acme-files"


# ---------------------------------------------------------------- existing files and a move (the full switch rules: tests/test_storage_switch.py)

def test_own_accounts_to_other_own_accounts_is_refused_while_files_exist_but_new_keys_for_the_same_place_are_fine(env, connected):
    client, h, maker = env
    assert client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"]).status_code == 200
    with maker() as s:
        kb = KnowledgeBase(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, name="Policies", client="c")
        s.add(kb)
        s.flush()
        s.add(KnowledgeDocument(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, collection_id=kb.id, filename="a.pdf", size_bytes=1, storage_url="voiceai-kb-documents/x_a.pdf"))
        s.commit()
    moved = client.put("/api/organization/storage/custom", json={**GOOD, "s3_bucket": "another-bucket"}, headers=h["admin"])
    assert moved.status_code == 409 and "already has Knowledge Base files" in moved.json()["detail"]
    # Same place, new keys: nothing is left behind, so it is allowed and deletes nothing.
    rotated = client.put("/api/organization/storage/custom", json={**GOOD, "aws_secret_access_key": "SECRETVALUE-rotated-0003"}, headers=h["admin"])
    assert rotated.status_code == 200
    with maker() as s:
        row = s.scalar(select(TenantStorageSettings))
        assert row.s3_bucket == "sharma-kb-files"
        assert tenant_storage.decrypt_secrets(DEFAULT_TENANT_ID, row.secrets_enc)["aws_secret_access_key"] == "SECRETVALUE-rotated-0003"
        assert s.scalar(select(KnowledgeDocument)) is not None


# ---------------------------------------------------------------- managed services consent

def test_managed_records_who_agreed_when_and_the_exact_words_on_the_consents_table(env):
    client, h, maker = env
    refused = client.post("/api/organization/storage/managed", json={"accept": False}, headers=h["admin"])
    assert refused.status_code == 422
    r = client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"])
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "managed" and body["secretFieldsSet"] == []
    assert body["consent"]["accepted"] is True and body["consent"]["acceptedByEmail"] == "admin@x.com"
    with maker() as s:
        mine = s.scalars(select(Consent).where(Consent.tenant_id == DEFAULT_TENANT_ID)).all()
        assert [c.storage_consent for c in mine] == ["managed"] and mine[0].storage_consent_updated_at is not None
        proof = mine[0].storage_consent_proof
        assert proof["state"] == "managed" and proof["email"] == "admin@x.com" and proof["userId"]
        assert proof["version"] == tenant_storage.CONSENT_VERSION and proof["wording"] == tenant_storage.CONSENT_WORDING
        theirs = s.scalars(select(Consent).where(Consent.tenant_id == OTHER)).all()
        assert [c.storage_consent for c in theirs] == [None]  # another company is untouched
    stamp = body["consent"]["acceptedAt"]
    again = client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"])
    assert again.status_code == 200 and again.json()["consent"]["acceptedAt"] == stamp  # the same state is not written again


def test_choosing_managed_removes_saved_own_storage(env, connected):
    client, h, maker = env
    assert client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"]).status_code == 200
    assert client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"]).status_code == 200
    with maker() as s:
        row = s.scalar(select(TenantStorageSettings))
        assert row.mode == "managed" and row.secrets_enc is None and row.s3_bucket is None and row.pinecone_host is None
    assert tenant_storage.get_custom_storage(DEFAULT_TENANT_ID) is None


# ---------------------------------------------------------------- reading a tenant's settings (hot path)

def test_platform_storage_is_used_unless_the_tenant_chose_its_own(env, connected):
    client, h, _ = env
    assert tenant_storage.get_custom_storage(DEFAULT_TENANT_ID) is None
    assert tenant_storage.get_custom_storage(None) is None
    client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    assert isinstance(tenant_storage.get_custom_storage(DEFAULT_TENANT_ID), CustomStorage)
    assert tenant_storage.get_choice(DEFAULT_TENANT_ID) == "custom" and tenant_storage.get_choice(OTHER) is None


def test_a_tenant_on_its_own_storage_never_falls_back_to_the_platforms(env, connected, monkeypatch):
    client, h, _ = env
    client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    tenant_storage.invalidate()
    monkeypatch.setattr(settings, "pii_encryption_master_key", "a-different-master-key")  # the key was changed
    with pytest.raises(TenantStorageError):
        tenant_storage.get_custom_storage(DEFAULT_TENANT_ID)
    with pytest.raises(TenantStorageError):
        s3_storage.upload_kb_document("voiceai-kb-documents/x.txt", b"data", tenant_id=DEFAULT_TENANT_ID)
    with pytest.raises(TenantStorageError):
        vector_store.search("hello", top_k=3, namespace="c", tenant_id=DEFAULT_TENANT_ID)


# ---------------------------------------------------------------- the Knowledge Base really uses the tenant's storage

def _custom(**over) -> CustomStorage:
    values = {k: v for k, v in GOOD.items()}
    values.update(over)
    return CustomStorage(**values)


def test_files_go_to_the_tenants_bucket_and_not_ours(monkeypatch):
    tid = uuid.uuid4()
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda t: _custom() if t == tid else None)
    tenant_client, platform_client = MagicMock(), MagicMock()
    monkeypatch.setattr(tenant_storage, "_s3_client", lambda cfg: tenant_client)
    monkeypatch.setattr(s3_storage, "_client", lambda: platform_client)
    monkeypatch.setattr(settings, "s3_bucket", "platform-bucket")

    s3_storage.upload_kb_document("voiceai-kb-documents/a.txt", b"x", tenant_id=tid)
    tenant_client.put_object.assert_called_once_with(Bucket="sharma-kb-files", Key="voiceai-kb-documents/a.txt", Body=b"x")
    platform_client.put_object.assert_not_called()

    s3_storage.upload_kb_document("voiceai-kb-documents/b.txt", b"y", tenant_id=uuid.uuid4())
    platform_client.put_object.assert_called_once_with(Bucket="platform-bucket", Key="voiceai-kb-documents/b.txt", Body=b"y")

    s3_storage.delete_kb_object("voiceai-kb-documents/a.txt", tenant_id=tid)
    tenant_client.delete_object.assert_called_once_with(Bucket="sharma-kb-files", Key="voiceai-kb-documents/a.txt")


def test_a_tenant_on_its_own_storage_never_uses_the_local_disk_fallback(monkeypatch, tmp_path):
    tid = uuid.uuid4()
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda t: _custom() if t == tid else None)
    client = MagicMock()
    monkeypatch.setattr(tenant_storage, "_s3_client", lambda cfg: client)
    monkeypatch.setattr(s3_storage, "is_configured", lambda: False)  # platform S3 not set up at all
    monkeypatch.setattr(settings, "storage_dir", str(tmp_path))
    doc = uuid.uuid4()
    key = storage.save_kb_document(doc, "price list.pdf", b"data", tenant_id=tid)
    assert key.startswith(f"voiceai-kb-documents/tenant_{tid.hex[-6:]}/files/")  # the company's own folder, in its own bucket
    client.put_object.assert_called_once()
    assert not list(tmp_path.rglob("*"))
    # A tenant without its own storage and no platform S3 still gets the old local-disk behaviour.
    local = storage.save_kb_document(doc, "price list.pdf", b"data", tenant_id=uuid.uuid4())
    assert (tmp_path / "kb").exists() and local.startswith(str(tmp_path))


def test_search_and_upload_use_the_tenants_pinecone_index_and_namespace(monkeypatch):
    tid = uuid.uuid4()
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda t: _custom() if t == tid else None)
    monkeypatch.setattr(settings, "pinecone_api_key", "platform-key")
    monkeypatch.setattr(settings, "pinecone_index_host", "platform.svc.pinecone.io")
    monkeypatch.setattr(vector_store, "_index", None)
    monkeypatch.setattr(vector_store, "_tenant_indexes", {})
    made: list[tuple] = []

    def fake_pinecone(api_key):
        client = MagicMock()
        client.Index.side_effect = lambda host: (made.append((api_key, host)) or MagicMock(name=f"idx-{host}"))
        return client

    monkeypatch.setattr(vector_store, "Pinecone", fake_pinecone)
    tenant_index = vector_store._get_index(tid)
    assert made == [(GOOD["pinecone_api_key"], GOOD["pinecone_host"])]
    assert vector_store._get_index(tid) is tenant_index and len(made) == 1  # one connection per tenant index
    platform_index = vector_store._get_index(uuid.uuid4())
    assert made[-1] == ("platform-key", "platform.svc.pinecone.io") and platform_index is not tenant_index

    assert vector_store._namespace("col-1", tid) == "hh-col-1"  # the tenant's own prefix, then the collection
    assert vector_store._namespace("col-1", uuid.uuid4()) == "col-1"
    assert vector_store._namespace(None, None) == settings.pinecone_namespace

    tenant_index.search.return_value = MagicMock(result=MagicMock(hits=[]))
    vector_store.search("refund?", top_k=2, namespace="col-1", tenant_id=tid)
    assert tenant_index.search.call_args.kwargs["namespace"] == "hh-col-1"
    vector_store.upsert([{"_id": "d#0", "text": "t"}], namespace="col-1", tenant_id=tid)
    assert tenant_index.upsert_records.call_args.kwargs["namespace"] == "hh-col-1"


# ---------------------------------------------------------------- the live checks

class _AwsError(Exception):
    def __init__(self, code):
        super().__init__(f"boom {GOOD['aws_secret_access_key']}")
        self.response = {"Error": {"Code": code}}


@pytest.mark.parametrize(
    "code,expected",
    [
        ("InvalidAccessKeyId", "does not recognise"),
        ("SignatureDoesNotMatch", "does not match"),
        ("NoSuchBucket", "does not exist"),
        ("AccessDenied", "not allowed"),
        ("PermanentRedirect", "different AWS region"),
    ],
)
def test_aws_errors_are_explained_without_leaking_secrets(monkeypatch, code, expected):
    client = MagicMock()
    client.head_bucket.side_effect = _AwsError(code)
    monkeypatch.setattr(tenant_storage, "_s3_client", lambda cfg: client)
    result = tenant_storage.check_aws(_custom())
    assert result.ok is False and expected in result.message
    for secret in SECRET_VALUES:
        assert secret not in result.message


def test_aws_check_writes_reads_and_removes_a_marker_file(monkeypatch):
    client = MagicMock()
    monkeypatch.setattr(tenant_storage, "_s3_client", lambda cfg: client)
    assert tenant_storage.check_aws(_custom()).ok is True
    put_key = client.put_object.call_args.kwargs["Key"]
    assert put_key.startswith("hh-connection-check/")
    client.delete_object.assert_called_once_with(Bucket="sharma-kb-files", Key=put_key)


def _fake_pinecone(monkeypatch, *, embed, stats_error=None):
    import pinecone

    client = MagicMock()
    client.describe_index.return_value = MagicMock(embed=embed)
    if stats_error:
        client.Index.return_value.describe_index_stats.side_effect = stats_error
    monkeypatch.setattr(pinecone, "Pinecone", lambda api_key: client)
    return client


def test_pinecone_check_needs_built_in_embedding_and_our_text_field(monkeypatch):
    _fake_pinecone(monkeypatch, embed=None)
    assert "no built-in embedding" in tenant_storage.check_pinecone(_custom()).message
    _fake_pinecone(monkeypatch, embed=MagicMock(field_map={"text": "body"}))
    wrong = tenant_storage.check_pinecone(_custom())
    assert wrong.ok is False and settings.pinecone_text_field in wrong.message
    _fake_pinecone(monkeypatch, embed=MagicMock(field_map={"text": settings.pinecone_text_field}))
    assert tenant_storage.check_pinecone(_custom()).ok is True


def test_pinecone_rejected_key_is_explained(monkeypatch):
    error = Exception("unauthorized")
    error.status = 401
    _fake_pinecone(monkeypatch, embed=MagicMock(field_map={"text": settings.pinecone_text_field}), stats_error=error)
    result = tenant_storage.check_pinecone(_custom())
    assert result.ok is False and "rejected this API key" in result.message
