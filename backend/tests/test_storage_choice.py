"""Step 1 of the storage work: the company's storage choice is a flag on the `consents` table, NULL until an Admin chooses.

  * the flag (app/services/storage_choice.py): written onto every Admin's newest consent row, read as the newest non-NULL value;
  * the gate: a Knowledge Base upload is refused (409, code storage_not_chosen) until the Admin has chosen;
  * the company's own AWS and Pinecone keys are encrypted with that company's own key (PII_ENCRYPTION_MASTER_KEY) and nothing
    secret reaches the proof, the audit log or any answer;
  * audit rows (storage.choice_set, storage.custom_updated) are written in the same transaction as the change;
  * the migration (e5f1b7d4a368).

Runs the real routes on in-memory SQLite (the fixtures of test_tenant_storage.py); AWS and Pinecone are faked."""

import asyncio
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
import sqlalchemy as sa
from fastapi import HTTPException
from sqlalchemy import MetaData, select

from app.config import settings
from app.models.app_audit_log import AppAuditLog
from app.models.tenant import DEFAULT_TENANT_ID
from app.models.tenant_storage import TenantStorageSettings
from app.models.user import Consent, User
from app.routers import knowledge as kb
from app.services import audit, storage_choice, tenant_storage
from app.services.tenant_storage import TenantStorageError

# The real app on SQLite, one company with an Admin and a User, another company with an Admin; AWS and Pinecone faked.
from test_tenant_storage import GOOD, OTHER, SECRET_VALUES, _config, connected, env  # noqa: F401  (fixtures are used by name)

BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def audit_on(env, monkeypatch):
    """The audit log is off in unit tests (tests/conftest.py); these tests are about its rows, so it is on, with its table."""
    client, headers, maker = env
    md = MetaData()
    copy = AppAuditLog.__table__.to_metadata(md)
    for col in copy.columns:
        col.server_default = None
    md.create_all(maker.kw["bind"], tables=[copy])
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", maker)


def _audit_rows(maker, action=None):
    with maker() as s:
        rows = s.scalars(select(AppAuditLog).order_by(AppAuditLog.seq)).all()
    return [r for r in rows if action is None or r.action == action]


# ------------------------------------------------------------------------------- the flag


def test_the_flag_is_null_on_every_row_until_an_admin_chooses(env):
    _, _, maker = env
    with maker() as s:
        assert [c.storage_consent for c in s.scalars(select(Consent)).all()] == [None, None]
        assert storage_choice.get_choice(s, DEFAULT_TENANT_ID) == storage_choice.Choice(None)


def test_choosing_writes_the_flag_onto_every_admins_newest_row_and_no_user_row(env):
    client, h, maker = env
    with maker() as s:
        second = User(email="admin2@x.com", name="Admin Two", role="admin", tenant_id=DEFAULT_TENANT_ID)
        ann = s.scalar(select(User).where(User.email == "ann@x.com"))
        s.add(second)
        s.flush()
        s.add(Consent(user_id=second.id, tenant_id=DEFAULT_TENANT_ID, version="v", action="accepted", email=second.email))
        s.add(Consent(user_id=ann.id, tenant_id=DEFAULT_TENANT_ID, version="v", action="accepted", email=ann.email))  # a plain User
        s.commit()
    assert client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"]).status_code == 200
    with maker() as s:
        rows = {u.email: c.storage_consent for c, u in s.execute(select(Consent, User).join(User, User.id == Consent.user_id)).all()}
    assert rows == {"admin@x.com": "managed", "admin2@x.com": "managed", "ann@x.com": None, "boss@acme.com": None}


def test_the_newest_non_null_value_counts_and_an_invalid_value_is_refused(env):
    _, _, maker = env
    with maker() as s:
        storage_choice.set_choice(s, DEFAULT_TENANT_ID, "managed", {"state": "managed"}, datetime(2026, 12, 1, tzinfo=timezone.utc))
        storage_choice.set_choice(s, DEFAULT_TENANT_ID, "custom", {"state": "custom"}, datetime(2026, 12, 2, tzinfo=timezone.utc))
        s.commit()
        got = storage_choice.get_choice(s, DEFAULT_TENANT_ID)
        assert got.value == "custom" and got.proof == {"state": "custom"}
        with pytest.raises(ValueError):
            storage_choice.set_choice(s, DEFAULT_TENANT_ID, "elsewhere", {})


def test_a_company_with_no_admin_consent_row_cannot_record_a_choice(env):
    client, h, maker = env
    with maker() as s:
        s.execute(sa.delete(Consent).where(Consent.tenant_id == DEFAULT_TENANT_ID))
        s.commit()
    r = client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"])
    assert r.status_code == 409 and "No signed agreement" in r.json()["detail"]
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)) is None  # nothing half-saved
    assert _audit_rows(maker, "storage.choice_set") == []


def test_two_companies_choose_separately(env):
    client, h, _ = env
    assert client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"]).status_code == 200
    assert client.get("/api/organization/storage", headers=h["boss2"]).json()["mode"] is None
    assert tenant_storage.get_choice(DEFAULT_TENANT_ID) == "managed" and tenant_storage.get_choice(OTHER) is None


# ------------------------------------------------------------------------------- the upload gate


def _upload(collection_id, db, ctx_choice):
    """Calls the real route function with the company's choice faked, a mock session and a file that must not be read before the gate."""
    file = MagicMock()
    file.read = MagicMock(side_effect=AssertionError("the file must not be read before the gate"))
    file.filename = "a.txt"
    return asyncio.run(kb.upload_document(collection_id, file=file, db=db, ctx=ctx_choice))


@pytest.mark.usefixtures("legacy_tenancy")
def test_an_upload_is_refused_until_the_company_has_chosen(monkeypatch):
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)
    monkeypatch.setattr(kb.storage_choice, "get_choice", lambda db_, tenant: storage_choice.Choice(None))
    ctx = SimpleNamespace(tenant_id=DEFAULT_TENANT_ID, user=SimpleNamespace(id=uuid.uuid4(), email="a@x.com", role="admin", tenant_id=DEFAULT_TENANT_ID))
    with pytest.raises(HTTPException) as e:
        _upload(uuid.uuid4(), db, ctx)
    assert e.value.status_code == 409 and e.value.detail["code"] == "storage_not_chosen"
    assert "Settings > Database Setup" in e.value.detail["message"]
    db.add.assert_not_called()  # no document row, no file, nothing stored


@pytest.mark.usefixtures("legacy_tenancy")
def test_a_chosen_company_gets_past_the_gate_and_drops_its_cached_storage_settings(monkeypatch):
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)
    monkeypatch.setattr(kb.storage_choice, "get_choice", lambda db_, tenant: storage_choice.Choice("managed"))
    monkeypatch.setattr(kb.tenant_folder, "assert_unique", lambda db_, tenant: None)  # the mock session cannot answer it (tests/test_storage_folder.py)
    dropped = []
    monkeypatch.setattr(kb.tenant_storage, "invalidate", lambda tenant=None: dropped.append(tenant))
    ctx = SimpleNamespace(tenant_id=DEFAULT_TENANT_ID, user=SimpleNamespace(id=uuid.uuid4(), email="a@x.com", role="admin", tenant_id=DEFAULT_TENANT_ID))
    with pytest.raises(AssertionError, match="must not be read before the gate"):  # it got past the gate and went on to read the file
        _upload(uuid.uuid4(), db, ctx)
    assert dropped == [DEFAULT_TENANT_ID]


@pytest.mark.usefixtures("legacy_tenancy")
def test_a_missing_migration_is_a_clear_503_not_a_crash(monkeypatch):
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=uuid.uuid4(), deleted_at=None)

    def missing(db_, tenant):
        raise storage_choice.StorageChoiceMissing()

    monkeypatch.setattr(kb.storage_choice, "get_choice", missing)
    ctx = SimpleNamespace(tenant_id=DEFAULT_TENANT_ID, user=SimpleNamespace(id=uuid.uuid4()))
    with pytest.raises(HTTPException) as e:
        _upload(uuid.uuid4(), db, ctx)
    assert e.value.status_code == 503


def test_the_knowledge_base_screen_can_ask_whether_the_company_has_chosen(env):
    client, h, _ = env
    assert client.get("/api/kb/storage-status", headers=h["admin"]).json() == {"chosen": False, "mode": None}
    client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"])
    assert client.get("/api/kb/storage-status", headers=h["admin"]).json() == {"chosen": True, "mode": "managed"}
    assert client.get("/api/kb/storage-status", headers=h["boss2"]).json() == {"chosen": False, "mode": None}  # another company
    assert client.get("/api/kb/storage-status", headers=h["ann"]).status_code == 403  # a person without the Knowledge Base page


# ------------------------------------------------------------------------------- custom: the flag, the proof and the keys


def test_custom_sets_the_flag_and_the_proof_holds_the_location_and_no_secret(env, connected):
    client, h, maker = env
    r = client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 200 and r.json()["mode"] == "custom"
    with maker() as s:
        row = s.scalars(select(Consent).where(Consent.tenant_id == DEFAULT_TENANT_ID, Consent.storage_consent.is_not(None))).first()
        proof = row.storage_consent_proof
    assert proof["state"] == "custom" and proof["email"] == "admin@x.com"
    assert proof["location"] == {
        "awsRegion": "ap-south-1", "s3Bucket": "sharma-kb-files", "pineconeHost": GOOD["pinecone_host"],
        "pineconeIndexName": "sharma-kb", "pineconeNamespace": "hh",
    }
    for secret in SECRET_VALUES:
        assert secret not in json.dumps(proof)


def test_the_own_keys_are_encrypted_with_the_companys_own_key(env, connected):
    client, h, maker = env
    client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    with maker() as s:
        token = s.scalar(select(TenantStorageSettings)).secrets_enc
    for secret in SECRET_VALUES:
        assert secret not in token
    assert tenant_storage.decrypt_secrets(DEFAULT_TENANT_ID, token)["aws_secret_access_key"] == GOOD["aws_secret_access_key"]
    with pytest.raises(TenantStorageError):  # another company's key cannot open it
        tenant_storage.decrypt_secrets(OTHER, token)


def test_without_the_server_key_the_save_is_refused_and_nothing_is_written(env, connected, monkeypatch):
    client, h, maker = env
    monkeypatch.setattr(settings, "pii_encryption_master_key", None)
    r = client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 503 and "cannot encrypt" in r.json()["detail"]
    for secret in SECRET_VALUES:
        assert secret not in r.text
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)) is None
        assert [c.storage_consent for c in s.scalars(select(Consent).where(Consent.tenant_id == DEFAULT_TENANT_ID)).all()] == [None]
    assert [r.action for r in _audit_rows(maker) if r.action.startswith("storage.")] == []


def test_going_back_to_managed_flips_the_flag_and_removes_the_saved_keys(env, connected):
    client, h, maker = env
    client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    assert client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"]).status_code == 200
    assert tenant_storage.get_choice(DEFAULT_TENANT_ID) == "managed" and tenant_storage.get_custom_storage(DEFAULT_TENANT_ID) is None
    with maker() as s:
        assert s.scalar(select(TenantStorageSettings)).secrets_enc is None


# ------------------------------------------------------------------------------- audit rows


def test_each_choice_writes_one_audit_row_naming_the_admin_the_company_and_no_secret(env, connected):
    client, h, maker = env
    client.post("/api/organization/storage/managed", json={"accept": True}, headers=h["admin"])
    client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"])
    client.put("/api/organization/storage/custom", json={**GOOD, "aws_access_key_id": "", "pinecone_api_key": "", "aws_secret_access_key": "SECRETVALUE-rotated-0003", "pinecone_namespace": "renamed"}, headers=h["admin"])
    rows = _audit_rows(maker)
    assert [r.action for r in rows] == ["storage.choice_set", "storage.choice_set", "storage.custom_updated"]
    first, second, third = rows
    assert first.details == {"from": None, "to": "managed", "consentVersion": tenant_storage.CONSENT_VERSION}
    assert second.details["from"] == "managed" and second.details["to"] == "custom"
    assert third.details["fieldsReplaced"] == ["aws_secret_access_key"] and third.details["location"]["searchNamespace"] == "renamed"
    assert second.details["location"]["searchIndex"] == "sharma-kb" and second.details["location"]["s3Bucket"] == "sharma-kb-files"  # not hidden
    for r in rows:
        assert r.tenant_id == DEFAULT_TENANT_ID and r.actor_email == "admin@x.com" and r.outcome == "success"
        assert r.entity_type == "company" and r.entity_id == str(DEFAULT_TENANT_ID)
        blob = json.dumps(r.details) + (r.reason or "")
        for secret in (*SECRET_VALUES, "SECRETVALUE-rotated-0003"):
            assert secret not in blob


def test_a_failed_connection_test_writes_no_audit_row(env, monkeypatch):
    from app.services.tenant_storage import CheckResult

    client, h, maker = env
    monkeypatch.setattr(tenant_storage, "check_aws", lambda cfg: CheckResult(False, "no"))
    monkeypatch.setattr(tenant_storage, "check_pinecone", lambda cfg: CheckResult(True, "ok"))
    assert client.put("/api/organization/storage/custom", json=GOOD, headers=h["admin"]).status_code == 422
    assert [r.action for r in _audit_rows(maker) if r.action.startswith("storage.")] == []  # (the generic api.put failure row is expected)


# ------------------------------------------------------------------------------- the migration


def test_the_migration_adds_the_three_nullable_columns_and_the_check_and_rolls_back_cleanly():
    path = BACKEND / "alembic" / "versions" / "e5f1b7d4a368_consents_storage_choice.py"
    source = path.read_text(encoding="utf8")
    assert 'revision: str = "e5f1b7d4a368"' in source and 'down_revision: Union[str, None] = "d4e0a6c3f257"' in source
    up, down = source.split("def downgrade()")
    for column in ("storage_consent ", "storage_consent_updated_at", "storage_consent_proof"):
        assert f"ADD COLUMN IF NOT EXISTS {column}" in up
    assert "NOT NULL" not in up.split("def upgrade()")[1].replace("IF NOT EXISTS", "")  # nullable: nothing changes for anyone until a choice
    assert "ck_consents_storage_consent" in up and "IS NULL OR storage_consent IN ('managed', 'custom')" in up
    # the check is dropped before the columns, the columns in reverse order
    assert down.index("DROP CONSTRAINT") < down.index("DROP COLUMN IF EXISTS storage_consent_proof") < down.index("DROP COLUMN IF EXISTS storage_consent_updated_at")
    assert down.index("DROP COLUMN IF EXISTS storage_consent_updated_at") < down.rindex("DROP COLUMN IF EXISTS storage_consent")


def test_the_model_and_the_migration_agree():
    cols = Consent.__table__.columns
    assert cols["storage_consent"].nullable and cols["storage_consent_updated_at"].nullable and cols["storage_consent_proof"].nullable
    assert any(c.name == "ck_consents_storage_consent" for c in Consent.__table__.constraints)
