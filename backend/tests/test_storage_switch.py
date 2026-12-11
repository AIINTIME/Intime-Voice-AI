"""Step 2 of the storage work: what happens to a company's Knowledge Base when it changes where its files are stored.

  * Managed -> own accounts: after the own accounts pass the connection test AND the Admin confirmed, the company's collections (active,
    recycle bin, purged-and-kept), documents, agent links, search vectors and files are deleted from OUR S3 and OUR Pinecone, selectively
    for that company, and only then is the switch saved. A failure leaves the company on Managed Services.
  * own accounts -> Managed: no confirmation; only our records and the saved keys are removed; the company's own AWS and Pinecone are
    never called (their files and vectors stay with them).
  * saving the same place again, or having nothing stored, deletes nothing and needs no confirmation.

Runs the real routes on in-memory SQLite (fixtures of test_tenant_storage.py). AWS and Pinecone are faked; nothing leaves the machine."""

import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock

import pytest
from sqlalchemy import MetaData, select

from app.models.app_audit_log import AppAuditLog
from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument
from app.models.tenant import DEFAULT_TENANT_ID
from app.models.tenant_storage import TenantStorageSettings
from app.models.user import Consent
from app.services import audit, storage, storage_choice, storage_switch, tenant_storage, vector_store

from test_tenant_storage import GOOD, OTHER, _config, connected, env  # noqa: F401  (fixtures are used by name; _config sets JWT_SECRET, which CI has no .env for)

PLATFORM_KEY = "voiceai-kb-documents/"
URL = "/api/organization/storage"


@pytest.fixture(autouse=True)
def audit_on(env, monkeypatch):
    client, headers, maker = env
    md = MetaData()
    copy = AppAuditLog.__table__.to_metadata(md)
    for col in copy.columns:
        col.server_default = None
    md.create_all(maker.kw["bind"], tables=[copy])
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", maker)


@pytest.fixture()
def remote(monkeypatch):
    """Records every call that would reach AWS or Pinecone."""
    calls = {"namespaces": [], "files": []}

    def delete_namespace(namespace, tenant_id=None):
        calls["namespaces"].append((str(namespace), tenant_id))

    def delete_file(storage_url, tenant_id=None, strict=False):
        calls["files"].append((storage_url, tenant_id, strict))

    monkeypatch.setattr(vector_store, "delete_namespace", delete_namespace)
    monkeypatch.setattr(storage, "delete_kb_document", delete_file)
    return calls


def _seed(maker, tenant=DEFAULT_TENANT_ID, *, active=1, in_bin=0, purged=0, docs_each=2, link=True):
    """Collections of a company: active, in the recycle bin, purged-and-kept. Returns the collection ids."""
    ids = []
    with maker() as s:
        for kind, n in (("active", active), ("bin", in_bin), ("purged", purged)):
            for i in range(n):
                now = datetime.now(timezone.utc)
                kb = KnowledgeBase(
                    id=uuid.uuid4(), tenant_id=tenant, name=f"{kind}{i}", client="c",
                    deleted_at=now if kind in ("bin", "purged") else None, purged_at=now if kind == "purged" else None,
                )
                s.add(kb)
                s.flush()
                for d in range(docs_each):
                    s.add(KnowledgeDocument(id=uuid.uuid4(), tenant_id=tenant, collection_id=kb.id, filename=f"{kind}{i}-{d}.pdf", size_bytes=10, storage_url=f"{PLATFORM_KEY}{uuid.uuid4()}_f.pdf"))
                if link:
                    s.add(AgentKnowledgeBase(tenant_id=tenant, agent_id=uuid.uuid4(), collection_id=kb.id))
                ids.append(kb.id)
        s.commit()
    return ids


def _counts(maker, tenant=DEFAULT_TENANT_ID):
    with maker() as s:
        return (
            len(s.scalars(select(KnowledgeBase).where(KnowledgeBase.tenant_id == tenant)).all()),
            len(s.scalars(select(KnowledgeDocument).where(KnowledgeDocument.tenant_id == tenant)).all()),
            len(s.scalars(select(AgentKnowledgeBase).where(AgentKnowledgeBase.tenant_id == tenant)).all()),
        )


def _audit(maker, action):
    with maker() as s:
        return [r for r in s.scalars(select(AppAuditLog).order_by(AppAuditLog.seq)).all() if r.action == action]


def _choose_managed(client, h):
    assert client.post(f"{URL}/managed", json={"accept": True}, headers=h["admin"]).status_code == 200


# ------------------------------------------------------------------------------- Managed -> own accounts


def test_without_the_confirmation_nothing_is_deleted_and_the_numbers_come_back(env, connected, remote):
    client, h, maker = env
    _choose_managed(client, h)
    _seed(maker, active=1, in_bin=1, purged=1, docs_each=2)  # 3 collections, 6 documents, 3 agent links
    r = client.put(f"{URL}/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 409
    detail = r.json()["detail"]
    assert detail["code"] == "storage_switch_confirm_required" and detail["action"] == "delete_from_platform"
    assert (detail["collections"], detail["documents"], detail["agentLinks"]) == (3, 6, 3)
    assert _counts(maker) == (3, 6, 3)
    assert remote == {"namespaces": [], "files": []}
    with maker() as s:
        assert storage_choice.get_choice(s, DEFAULT_TENANT_ID).value == "managed"
        assert s.scalar(select(TenantStorageSettings).where(TenantStorageSettings.secrets_enc.is_not(None))) is None


def test_a_failed_connection_test_deletes_nothing_even_when_confirmed(env, monkeypatch, remote):
    client, h, maker = env
    _choose_managed(client, h)
    _seed(maker)
    monkeypatch.setattr(tenant_storage, "check_aws", lambda cfg: tenant_storage.CheckResult(False, "Access denied."))
    monkeypatch.setattr(tenant_storage, "check_pinecone", lambda cfg: tenant_storage.CheckResult(True, "Connected."))
    r = client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"])
    assert r.status_code == 422
    assert _counts(maker) == (1, 2, 1) and remote == {"namespaces": [], "files": []}


def test_confirmed_switch_deletes_only_this_companys_data_then_saves_the_choice(env, connected, remote):
    client, h, maker = env
    _choose_managed(client, h)
    mine = _seed(maker, active=1, in_bin=1, purged=1, docs_each=2)
    theirs = _seed(maker, OTHER, active=1, docs_each=3)  # another company: must stay untouched
    r = client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"])
    assert r.status_code == 200 and r.json()["mode"] == "custom"
    assert _counts(maker) == (0, 0, 0)
    assert _counts(maker, OTHER) == (1, 3, 1)
    # One namespace per collection of THIS company (the namespace is the collection id), never the index and never the other company's.
    assert sorted(ns for ns, _ in remote["namespaces"]) == sorted(str(i) for i in mine)
    assert not any(ns == str(theirs[0]) for ns, _ in remote["namespaces"])
    assert {t for _, t in remote["namespaces"]} == {DEFAULT_TENANT_ID}
    # Every stored file, and the delete must raise on failure (strict), because a file left behind would be a footprint.
    assert len(remote["files"]) == 6 and all(url.startswith(PLATFORM_KEY) and t == DEFAULT_TENANT_ID and strict for url, t, strict in remote["files"])
    with maker() as s:
        assert storage_choice.get_choice(s, DEFAULT_TENANT_ID).value == "custom"
        assert s.scalar(select(TenantStorageSettings)).secrets_enc


def test_the_wipe_and_the_switch_are_audited_with_numbers_and_no_secret(env, connected, remote):
    client, h, maker = env
    _choose_managed(client, h)
    _seed(maker, active=2, docs_each=1)
    assert client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"]).status_code == 200
    wiped = _audit(maker, "storage.kb_wiped")
    assert len(wiped) == 2 and all(r.details == {"documents": 1, "agentLinks": 1} and r.tenant_id == DEFAULT_TENANT_ID for r in wiped)
    switched = [r for r in _audit(maker, "storage.choice_set") if (r.details or {}).get("to") == "custom"]
    assert len(switched) == 1
    assert switched[0].details["from"] == "managed" and switched[0].details["removed"] == {"collections": 2, "documents": 2, "agentLinks": 2}
    blob = str(_audit(maker, "storage.kb_wiped") + switched)
    for secret in (GOOD["aws_access_key_id"], GOOD["aws_secret_access_key"], GOOD["pinecone_api_key"]):
        assert secret not in blob


def test_a_search_service_failure_leaves_the_company_on_managed_services(env, connected, remote, monkeypatch):
    client, h, maker = env
    _choose_managed(client, h)
    _seed(maker)

    def boom(namespace, tenant_id=None):
        raise RuntimeError("pinecone down")

    monkeypatch.setattr(vector_store, "delete_namespace", boom)
    r = client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"])
    assert r.status_code == 502 and "Nothing was switched" in r.json()["detail"]
    assert _counts(maker) == (1, 2, 1)  # rows stay, so the company can try again
    with maker() as s:
        assert storage_choice.get_choice(s, DEFAULT_TENANT_ID).value == "managed"
        assert s.scalar(select(TenantStorageSettings).where(TenantStorageSettings.secrets_enc.is_not(None))) is None
    assert _audit(maker, "storage.kb_wiped") == []


def test_a_file_that_cannot_be_deleted_also_stops_the_switch(env, connected, remote, monkeypatch):
    client, h, maker = env
    _choose_managed(client, h)
    _seed(maker)

    def boom(storage_url, tenant_id=None, strict=False):
        raise OSError("s3 down")

    monkeypatch.setattr(storage, "delete_kb_document", boom)
    r = client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"])
    assert r.status_code == 502 and _counts(maker) == (1, 2, 1)
    with maker() as s:
        assert storage_choice.get_choice(s, DEFAULT_TENANT_ID).value == "managed"


def test_a_company_with_nothing_stored_switches_without_any_confirmation(env, connected, remote):
    client, h, maker = env
    _choose_managed(client, h)
    r = client.put(f"{URL}/custom", json=GOOD, headers=h["admin"])
    assert r.status_code == 200 and remote == {"namespaces": [], "files": []}


def test_a_company_that_never_chose_is_on_the_platform_so_its_old_data_is_wiped_too(env, connected, remote):
    client, h, maker = env
    _seed(maker)  # an old collection from before the choice existed; the flag is still NULL
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 409
    r = client.put(f"{URL}/custom", json={**GOOD, "confirm_delete": True}, headers=h["admin"])
    assert r.status_code == 200 and _counts(maker) == (0, 0, 0) and len(remote["namespaces"]) == 1


def test_saving_the_same_place_again_deletes_nothing(env, connected, remote):
    client, h, maker = env
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    _seed(maker)
    r = client.put(f"{URL}/custom", json={**GOOD, "aws_secret_access_key": "SECRETVALUE-rotated-0003"}, headers=h["admin"])
    assert r.status_code == 200 and _counts(maker) == (1, 2, 1) and remote == {"namespaces": [], "files": []}


# ------------------------------------------------------------------------------- own accounts -> Managed


def test_back_to_managed_asks_nothing_removes_only_our_records_and_never_calls_the_companys_own_accounts(env, connected, remote):
    client, h, maker = env
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    _seed(maker, active=1, in_bin=1, docs_each=2)
    _seed(maker, OTHER, active=1)
    assert _counts(maker) == (2, 4, 2)

    ok = client.post(f"{URL}/managed", json={"accept": True}, headers=h["admin"])  # no confirmation is asked for this direction
    assert ok.status_code == 200 and ok.json()["mode"] == "managed" and ok.json()["secretFieldsSet"] == []
    assert _counts(maker) == (0, 0, 0) and _counts(maker, OTHER) == (1, 2, 1)
    assert remote == {"namespaces": [], "files": []}  # nothing was sent to the company's own AWS or Pinecone
    with maker() as s:
        row = s.scalar(select(TenantStorageSettings))
        assert row.secrets_enc is None and row.s3_bucket is None
    done = [r for r in _audit(maker, "storage.choice_set") if (r.details or {}).get("to") == "managed"][-1]
    assert done.details["removed"] == {"collections": 2, "documents": 4, "agentLinks": 2}


def test_own_accounts_to_other_own_accounts_stays_refused_while_files_exist(env, connected, remote):
    client, h, maker = env
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    _seed(maker)
    r = client.put(f"{URL}/custom", json={**GOOD, "s3_bucket": "another-bucket", "confirm_delete": True}, headers=h["admin"])
    assert r.status_code == 409 and "already has Knowledge Base files" in r.json()["detail"]
    assert _counts(maker) == (1, 2, 1) and remote == {"namespaces": [], "files": []}


# ------------------------------------------------------------------------------- the helpers


def test_count_kb_counts_every_collection_of_one_company(env):
    _, _, maker = env
    _seed(maker, active=1, in_bin=1, purged=1, docs_each=1)
    _seed(maker, OTHER, active=2, docs_each=5)
    with maker() as s:
        assert storage_switch.count_kb(s, DEFAULT_TENANT_ID).as_dict() == {"collections": 3, "documents": 3, "agentLinks": 3}


@pytest.mark.parametrize("bad", ["", "hiandhello", "default", "not-a-uuid", None])
def test_delete_namespace_refuses_anything_but_a_collection_id(bad):
    """A blank or default namespace would wipe other data in the shared platform index (it holds other environments' namespaces)."""
    with pytest.raises(ValueError):
        vector_store.delete_namespace(bad)


def test_delete_namespace_deletes_one_namespace_and_ignores_one_that_never_existed(monkeypatch):
    index = MagicMock()
    monkeypatch.setattr(vector_store, "_get_index", lambda tenant_id=None: index)
    monkeypatch.setattr(tenant_storage, "get_custom_storage", lambda tenant_id=None: None)
    cid = str(uuid.uuid4())
    vector_store.delete_namespace(cid, tenant_id=DEFAULT_TENANT_ID)
    index.delete.assert_called_once_with(delete_all=True, namespace=cid)

    class NotFound(Exception):
        status = 404

    index.delete.side_effect = NotFound("Namespace not found")
    vector_store.delete_namespace(cid)  # nothing was ever uploaded to this collection: not an error
    index.delete.side_effect = RuntimeError("boom")
    with pytest.raises(RuntimeError):
        vector_store.delete_namespace(cid)


def test_back_to_managed_with_nothing_stored_works_and_a_confirm_flag_is_simply_ignored(env, connected, remote):
    client, h, maker = env
    assert client.put(f"{URL}/custom", json=GOOD, headers=h["admin"]).status_code == 200
    ok = client.post(f"{URL}/managed", json={"accept": True, "confirm_delete": True}, headers=h["admin"])
    assert ok.status_code == 200 and ok.json()["mode"] == "managed" and remote == {"namespaces": [], "files": []}
