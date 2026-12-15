"""Settings > Recycle Bin: does deleting an agent, a telephony number, a tool, a knowledge base or a contact go to
the company's own recycle bin at all, or happen for good right away? (app/services/recycle_bin.py,
app/routers/recycle_bin.py, the `recycle_bin_settings` table.)

  * one value per company per kind, default on (every tenant that predates the table reads as on)
  * on: delete is the existing soft delete (recycle bin), as before this feature existed
  * off: delete goes straight to the same "delete permanently" code each kind already has
  * turning a kind OFF purges everything already sitting in that kind's recycle bin, for good — needs a confirm
    once there is something to lose (the screen is shown the counts first, same shape as Retention's own uncheck)
  * turning a kind back ON only protects deletes made after that point: nothing purged when it was off comes back
  * only an Admin can change it; another company is never touched

Runs the real routes on in-memory SQLite, following the shape of tests/test_agent_recycle_limits.py (its fixture
already solves "which stub tables does a real purge touch") and tests/test_retention.py (its `vectors` fixture for
a knowledge base purge's search-service/file-store calls)."""

import json
import os
import re
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import ARRAY, DefaultClause, MetaData, create_engine, event, select, text  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models.access import AccessItem, Page, ResourceAssignment, SubPage, TenantAccessCap, TenantPageAccess, UserPageAccess  # noqa: E402
from app.models.agent import Agent  # noqa: E402
from app.models.agent_routing_rule import AgentRoutingRule  # noqa: E402
from app.models.agent_version import AgentVersion  # noqa: E402
from app.models.api_key import ApiAuditLog  # noqa: E402
from app.models.app_audit_log import AppAuditLog  # noqa: E402
from app.models.call import Call  # noqa: E402
from app.models.call_usage import CallUsage, CallUsageItem  # noqa: E402
from app.models.campaign import Campaign, CampaignContact  # noqa: E402
from app.models.contact import Contact, ContactAuditLog  # noqa: E402
from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase, KnowledgeDocument  # noqa: E402
from app.models.phone_number import PhoneNumber  # noqa: E402
from app.models.playground_session import PlaygroundSession  # noqa: E402
from app.models.recycle_bin import RecycleBinSettings  # noqa: E402
from app.models.regression import RegressionRun, RegressionRunResult, RegressionScenario  # noqa: E402
from app.models.scheduled_call import ScheduledCall  # noqa: E402
from app.models.support_ticket import SupportTicket  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.tool import Tool  # noqa: E402
from app.models.user import AuthIdentity, Consent, RefreshToken, User  # noqa: E402
from app.services import audit  # noqa: E402
from app.services import auth as auth_svc  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()
URL = "/api/settings/recycle-bin"


@compiles(ARRAY, "sqlite")
def _array_as_text(type_, compiler, **kw):  # the tests never read these columns
    return "TEXT"


TABLES = (
    Tenant, User, Page, SubPage, TenantPageAccess, UserPageAccess, AccessItem, TenantAccessCap, ResourceAssignment, AuthIdentity, RefreshToken,
    ApiAuditLog, AppAuditLog, Agent, AgentVersion, AgentRoutingRule, PhoneNumber, Tool, KnowledgeBase, KnowledgeDocument, AgentKnowledgeBase,
    Contact, ContactAuditLog, Call, CallUsage, CallUsageItem, Campaign, CampaignContact, ScheduledCall, PlaygroundSession, RegressionScenario,
    RegressionRun, RegressionRunResult, SupportTicket, Consent, RecycleBinSettings,
)


def _lenient(col):
    """SQLite has no gen_random_uuid() and no '::type' casts in defaults."""
    if not hasattr(col.server_default, "arg"):  # an Identity column: nothing to rewrite
        return
    arg = str(col.server_default.arg)
    if "gen_random_uuid" in arg:
        col.server_default = None
    elif "::" in arg:
        col.server_default = DefaultClause(text(re.sub(r"::\w+", "", arg)))


def _make_engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for model in TABLES:
        copy = model.__table__.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                _lenient(col)
    for table in md.tables.values():  # foreign keys to tables this test does not create (evaluators, sip trunks, ...) are dropped
        for fk in list(table.foreign_key_constraints):
            if fk.elements[0].target_fullname.split(".")[0] not in md.tables:
                for el in fk.elements:
                    el.parent.foreign_keys.discard(el)
                    table.foreign_keys.discard(el)
                table.constraints.discard(fk)
    md.create_all(engine)
    return engine


@pytest.fixture(autouse=True)
def _arrays_on_sqlite(monkeypatch):
    monkeypatch.setattr(ARRAY, "bind_processor", lambda self, dialect: (lambda v: None if v is None else json.dumps(v)))
    monkeypatch.setattr(ARRAY, "result_processor", lambda self, dialect, coltype: (lambda v: None if v is None else json.loads(v)))


@pytest.fixture(autouse=True)
def _ids_on_sqlite():
    def give_id(mapper, connection, target):
        if getattr(target, "id", None) is None:
            target.id = uuid.uuid4()

    models = (Agent, AgentVersion, PlaygroundSession, AppAuditLog, AgentRoutingRule, Campaign, Call, ScheduledCall, RegressionRunResult, ContactAuditLog)
    for model in models:
        event.listen(model, "before_insert", give_id)
    yield
    for model in models:
        event.remove(model, "before_insert", give_id)


@pytest.fixture()
def env(monkeypatch):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    engine = _make_engine()
    maker = sessionmaker(bind=engine)
    with maker() as s:
        seed_catalogue(s)
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Sharma Traders", slug="sharma", status="active"))
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme", status="active"))
        s.commit()
        admin = auth_svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        user = auth_svc.create_password_user(s, email="user@x.com", name="User", password=PW, role="user", tenant_id=DEFAULT_TENANT_ID)
        boss = auth_svc.create_password_user(s, email="boss@acme.com", name="Boss", password=PW, role="admin", tenant_id=OTHER)
        s.commit()
        tokens = {n: auth_svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("user", user), ("boss", boss))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    monkeypatch.setattr(audit, "ENABLED", False)
    client = TestClient(app)
    headers = {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}
    yield SimpleNamespace(client=client, admin=headers["admin"], user=headers["user"], boss=headers["boss"], maker=maker)
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture()
def vectors(monkeypatch):
    """A fake search service and file store for a knowledge base purge: records what was deleted, can be made to fail."""
    from app.services import storage, vector_store

    calls = SimpleNamespace()
    calls.deleted_prefixes, calls.files, calls.fail = [], [], False

    def fake_delete(prefix, namespace=None, tenant_id=None):
        if calls.fail:
            raise RuntimeError("pinecone down")
        calls.deleted_prefixes.append((prefix, namespace, tenant_id))

    monkeypatch.setattr(vector_store, "delete_by_prefix", fake_delete)
    monkeypatch.setattr(storage, "delete_kb_document", lambda url, tenant_id=None: calls.files.append(url))
    return calls


@pytest.fixture(autouse=True)
def _no_livekit(monkeypatch):
    """Telephony purges never need a real LiveKit call in these tests."""
    from unittest.mock import AsyncMock

    from app.services import livekit_inbound

    monkeypatch.setattr(livekit_inbound, "unregister_outbound_number", AsyncMock(return_value=None))
    monkeypatch.setattr(livekit_inbound, "register_outbound_number", AsyncMock(return_value=None))


def _get(env, headers=None):
    return env.client.get(URL, headers=headers or env.admin)


def _put(env, headers=None, confirm=False, **wanted):
    body = {"agent": True, "telephony": True, "tools": True, "kb": True, "contact": True, "confirm": confirm}
    body.update(wanted)
    return env.client.put(URL, json=body, headers=headers or env.admin)


def _agent(env, tenant=DEFAULT_TENANT_ID, deleted=True):
    aid = uuid.uuid4()
    with env.maker() as s:
        s.add(Agent(id=aid, name="Bot", tenant_id=tenant, deleted_at=datetime.now(timezone.utc) if deleted else None))
        s.commit()
    return aid


def _phone(env, tenant=DEFAULT_TENANT_ID, deleted=True, number=None):
    pid = uuid.uuid4()
    with env.maker() as s:
        s.add(PhoneNumber(id=pid, tenant_id=tenant, number=number or f"+91{uuid.uuid4().int % 10**10:010d}", deleted_at=datetime.now(timezone.utc) if deleted else None))
        s.commit()
    return pid


def _tool(env, tenant=DEFAULT_TENANT_ID, deleted=True):
    tid = uuid.uuid4()
    with env.maker() as s:
        s.add(Tool(id=tid, name="t", description="d", url="https://hooks.example.com/x", tenant_id=tenant, headers=[], parameters=[], deleted_at=datetime.now(timezone.utc) if deleted else None))
        s.commit()
    return tid


def _kb(env, tenant=DEFAULT_TENANT_ID, deleted=True, docs=1):
    kid = uuid.uuid4()
    with env.maker() as s:
        s.add(KnowledgeBase(id=kid, name="kb", client="c", tenant_id=tenant, deleted_at=datetime.now(timezone.utc) if deleted else None))
        s.flush()
        for i in range(docs):
            s.add(KnowledgeDocument(id=uuid.uuid4(), collection_id=kid, filename=f"f{i}.txt", size_bytes=1, storage_url=f"kb/{kid}/f{i}", tenant_id=tenant))
        s.commit()
    return kid


def _contact(env, tenant=DEFAULT_TENANT_ID, deleted=True):
    cid = uuid.uuid4()
    with env.maker() as s:
        s.add(Contact(id=cid, name="Keshav", phone="+919000000001", pii_encrypted=False, tenant_id=tenant, deleted_at=datetime.now(timezone.utc) if deleted else None))
        s.commit()
    return cid


def _count(env, model, **where):
    import sqlalchemy as sa

    with env.maker() as s:
        stmt = select(sa.func.count()).select_from(model)
        for key, value in where.items():
            stmt = stmt.where(getattr(model, key) == value)
        return s.scalar(stmt)


# --------------------------------------------------------------- reading and saving the choice

def test_nothing_set_means_every_kind_is_on_by_default(env):
    body = _get(env).json()
    assert body["available"] is True
    assert body["canChange"] is True
    for kind in ("agent", "telephony", "tools", "kb", "contact"):
        assert body[kind] == {"enabled": True, "updatedAt": None}


def test_a_user_without_page_access_cannot_view_or_change_it(env):
    """A freshly created "user" role has no UserPageAccess row at all yet — the same access gate every other
    Settings sub-page already enforces (app/services/tenancy.py::require_page/require_admin_page), not something
    this feature changes."""
    assert _get(env, env.user).status_code == 403
    assert _put(env, env.user, agent=False).status_code == 403


def test_turning_a_kind_off_with_an_empty_bin_needs_no_confirm(env):
    r = _put(env, agent=False)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["agent"]["enabled"] is False
    assert body["agent"]["updatedAt"] is not None
    assert body["telephony"]["enabled"] is True  # untouched kinds are unaffected


def test_turning_a_kind_back_on_is_a_plain_save_with_nothing_to_purge(env):
    _put(env, agent=False)
    r = _put(env, agent=True)
    assert r.status_code == 200
    assert r.json()["agent"]["enabled"] is True


# --------------------------------------------------------------- the destructive uncheck

def test_turning_a_kind_off_with_items_in_its_bin_needs_confirm(env):
    _agent(env)
    r = _put(env, agent=False)
    assert r.status_code == 409, r.text
    detail = r.json()["detail"]
    assert detail["code"] == "recycle_bin_confirm_required"
    assert detail["toDelete"] == {"agent": 1}
    # Nothing changed and nothing was purged.
    assert _get(env).json()["agent"]["enabled"] is True
    assert _count(env, Agent) == 1


def test_confirming_purges_every_agent_in_the_bin_and_turns_the_kind_off(env):
    a1, a2 = _agent(env), _agent(env)
    live = _agent(env, deleted=False)  # not in the bin: must survive
    r = _put(env, agent=False, confirm=True)
    assert r.status_code == 200, r.text
    assert r.json()["agent"]["enabled"] is False
    assert _count(env, Agent) == 1  # only the still-live one remains
    with env.maker() as s:
        assert s.get(Agent, live) is not None
        assert s.get(Agent, a1) is None and s.get(Agent, a2) is None


def test_turning_it_back_on_afterwards_does_not_resurrect_what_was_purged(env):
    _agent(env)
    _put(env, agent=False, confirm=True)
    assert _count(env, Agent) == 0
    r = _put(env, agent=True)
    assert r.status_code == 200
    assert r.json()["agent"]["enabled"] is True
    assert _count(env, Agent) == 0  # still gone


def test_history_still_shows_deleted_agent_after_a_toggle_off_purge(env):
    aid = _agent(env, deleted=False)
    with env.maker() as s:
        call = Call(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, agent_id=aid, direction="outbound", started_at=datetime.now(timezone.utc), disposition="completed", breach_tags=[])
        s.add(call)
        s.commit()
        call_id = call.id
    with env.maker() as s:
        s.get(Agent, aid).deleted_at = datetime.now(timezone.utc)
        s.commit()
    _put(env, agent=False, confirm=True)
    with env.maker() as s:
        kept = s.get(Call, call_id)
        assert kept is not None and kept.agent_id is None  # the row stays, the link is gone


def test_a_phone_number_purge_unregisters_the_outbound_trunk(env, monkeypatch):
    from app.services import livekit_inbound

    pid = _phone(env, number="+14155550100")
    with env.maker() as s:
        s.get(PhoneNumber, pid).provider = "twilio"
        s.commit()
    r = _put(env, telephony=False, confirm=True)
    assert r.status_code == 200, r.text
    livekit_inbound.unregister_outbound_number.assert_awaited_once_with("twilio", "+14155550100")
    assert _count(env, PhoneNumber) == 0


def test_a_tool_purge_respects_retention_off_by_default_and_deletes_for_real(env):
    """No consent row exists for this company: Retention (Settings > Personalization) defaults to off, so the
    purge deletes the tool for real rather than keeping it for the Super Admin."""
    _tool(env)
    r = _put(env, tools=False, confirm=True)
    assert r.status_code == 200, r.text
    assert _count(env, Tool) == 0


def test_a_knowledge_base_purge_deletes_its_vectors_and_files(env, vectors):
    _kb(env, docs=2)
    r = _put(env, kb=False, confirm=True)
    assert r.status_code == 200, r.text
    assert _count(env, KnowledgeBase) == 0
    assert _count(env, KnowledgeDocument) == 0
    assert len(vectors.deleted_prefixes) == 2  # one search-service delete per document
    assert len(vectors.files) == 2


def test_a_knowledge_base_purge_that_fails_leaves_everything_as_it_was(env, vectors):
    kid = _kb(env, docs=1)
    vectors.fail = True
    r = _put(env, kb=False, confirm=True)
    assert r.status_code == 502, r.text
    assert _count(env, KnowledgeBase) == 1  # nothing destroyed
    with env.maker() as s:
        assert s.get(KnowledgeBase, kid).purged_at is None
    # The toggle was not saved either: Retention.py's own all-or-nothing rule for its uncheck.
    assert _get(env).json()["kb"]["enabled"] is True


def test_a_contact_purge_keeps_its_call_history_as_deleted_contact(env):
    cid = _contact(env)
    with env.maker() as s:
        call = Call(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, contact_id=cid, direction="outbound", started_at=datetime.now(timezone.utc), disposition="completed", breach_tags=[])
        s.add(call)
        s.commit()
        call_id = call.id
    r = _put(env, contact=False, confirm=True)
    assert r.status_code == 200, r.text
    assert _count(env, Contact) == 0
    with env.maker() as s:
        kept = s.get(Call, call_id)
        assert kept is not None and kept.contact_id is None
        trail = s.scalar(select(ContactAuditLog).where(ContactAuditLog.action == "purged"))
        assert trail is not None and "Keshav" in trail.reason


def test_several_kinds_turning_off_at_once_report_all_their_counts_together(env):
    _agent(env)
    _tool(env)
    r = _put(env, agent=False, tools=False)
    assert r.status_code == 409, r.text
    assert r.json()["detail"]["toDelete"] == {"agent": 1, "tools": 1}
    r = _put(env, agent=False, tools=False, confirm=True)
    assert r.status_code == 200, r.text
    assert _count(env, Agent) == 0 and _count(env, Tool) == 0


# --------------------------------------------------------------- deletes while a kind is off

def test_deleting_an_agent_while_its_recycle_bin_is_off_purges_it_immediately(env):
    _put(env, agent=False)
    r = env.client.post("/api/agents", json={"name": "Sales Bot"}, headers=env.admin)
    assert r.status_code == 201, r.text
    agent_id = r.json()["id"]
    r = env.client.delete(f"/api/agents/{agent_id}", headers=env.admin)
    assert r.status_code == 204, r.text
    assert _count(env, Agent) == 0  # never even reached the bin


def test_deleting_an_agent_while_its_recycle_bin_is_on_only_soft_deletes(env):
    r = env.client.post("/api/agents", json={"name": "Sales Bot"}, headers=env.admin)
    agent_id = r.json()["id"]
    r = env.client.delete(f"/api/agents/{agent_id}", headers=env.admin)
    assert r.status_code == 204, r.text
    with env.maker() as s:
        row = s.get(Agent, uuid.UUID(agent_id))
        assert row is not None and row.deleted_at is not None


# --------------------------------------------------------------- tenant isolation

def test_another_company_s_count_and_choice_are_never_touched(env):
    _agent(env, tenant=OTHER)
    assert _get(env).json()["agent"]["enabled"] is True  # this company's own bin is empty
    r = _put(env, agent=False)  # nothing of this company's own to confirm
    assert r.status_code == 200, r.text
    assert _count(env, Agent, tenant_id=OTHER) == 1  # the other company's agent survives untouched


def test_the_migration_is_one_step_on_the_chain():
    from pathlib import Path

    from alembic.config import Config
    from alembic.script import ScriptDirectory

    scripts = ScriptDirectory.from_config(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")))
    rev = scripts.get_revision("e2a7c4f9b315")
    assert rev is not None and rev.down_revision == "g7b3d9e1c580"
