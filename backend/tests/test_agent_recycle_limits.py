"""Agents: the Recycle bin, Delete permanently, and the company's agent and version limits.

Delete moves an agent to the Recycle bin (soft delete, as before). Restore brings it back. Delete permanently removes the agent row for good:
its versions, links, routing rules and regression tests go with it; calls, scheduled calls, campaigns, call usage and Test Agent chats stay and
show "Deleted agent". The limits come from sa_tenant_agent_config (Super Admin): the company's agents in total (the bin does not count) and
the versions of one agent (the live one cannot be deleted). Runs the real routes on in-memory SQLite, no network, no phone."""

import json
import os
import re
import uuid
from datetime import datetime, timezone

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
from app.models.contact import Contact  # noqa: E402
from app.models.knowledge import AgentKnowledgeBase, KnowledgeBase  # noqa: E402
from app.models.phone_number import PhoneNumber  # noqa: E402
from app.models.playground_session import PlaygroundSession  # noqa: E402
from app.models.regression import RegressionRun, RegressionRunResult, RegressionScenario  # noqa: E402
from app.models.sa_registry import sa_tenant_agent_config  # noqa: E402
from app.models.scheduled_call import ScheduledCall  # noqa: E402
from app.models.support_ticket import SupportTicket  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.services import audit, agent_limits, agent_purge  # noqa: E402
from app.services import auth as auth_svc  # noqa: E402
from app.services.catalogue import seed_catalogue  # noqa: E402

PW = "correct horse"
OTHER = uuid.uuid4()
A = "/api/agents"


@compiles(ARRAY, "sqlite")
def _array_as_text(type_, compiler, **kw):  # the tests never read these columns
    return "TEXT"


TABLES = (
    Tenant, User, Page, SubPage, TenantPageAccess, UserPageAccess, AccessItem, TenantAccessCap, ResourceAssignment, AuthIdentity, RefreshToken,
    ApiAuditLog, AppAuditLog, Agent, AgentVersion, AgentRoutingRule, PhoneNumber, KnowledgeBase, AgentKnowledgeBase, Contact, Call, CallUsage,
    CallUsageItem, Campaign, CampaignContact, ScheduledCall, PlaygroundSession, RegressionScenario, RegressionRun, RegressionRunResult, SupportTicket,
)


def _lenient(col):
    """SQLite has no gen_random_uuid() and no '::type' casts in defaults."""
    if not hasattr(col.server_default, "arg"):  # an Identity column (the ticket number): nothing to rewrite
        return
    arg = str(col.server_default.arg)
    if "gen_random_uuid" in arg:
        col.server_default = None
    elif "::" in arg:
        col.server_default = DefaultClause(text(re.sub(r"::\w+", "", arg)))


def _make_engine(*, limits_table=True):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for model in TABLES:
        copy = model.__table__.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                _lenient(col)
    if limits_table:
        sa_tenant_agent_config.to_metadata(md)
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
    """SQLite cannot bind a Python list: the generic ARRAY type stores it as JSON text here. PostgreSQL has its own ARRAY class and is not affected."""
    monkeypatch.setattr(ARRAY, "bind_processor", lambda self, dialect: (lambda v: None if v is None else json.dumps(v)))
    monkeypatch.setattr(ARRAY, "result_processor", lambda self, dialect, coltype: (lambda v: None if v is None else json.loads(v)))


@pytest.fixture(autouse=True)
def _ids_on_sqlite():
    def give_id(mapper, connection, target):
        if getattr(target, "id", None) is None:
            target.id = uuid.uuid4()

    for model in (Agent, AgentVersion, PlaygroundSession, AppAuditLog, AgentRoutingRule, Campaign, Call, ScheduledCall, RegressionRunResult):
        event.listen(model, "before_insert", give_id)
    yield
    for model in (Agent, AgentVersion, PlaygroundSession, AppAuditLog, AgentRoutingRule, Campaign, Call, ScheduledCall, RegressionRunResult):
        event.remove(model, "before_insert", give_id)


def _build(monkeypatch, *, limits_table=True):
    monkeypatch.setattr(settings, "jwt_secret", "x" * 48)
    engine = _make_engine(limits_table=limits_table)
    maker = sessionmaker(bind=engine)
    with maker() as s:
        seed_catalogue(s)
        s.add(Tenant(id=DEFAULT_TENANT_ID, name="Sharma Traders", slug="sharma", status="active"))
        s.add(Tenant(id=OTHER, name="Acme Corp", slug="acme", status="active"))
        s.commit()
        admin = auth_svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=DEFAULT_TENANT_ID)
        boss = auth_svc.create_password_user(s, email="boss@acme.com", name="Boss", password=PW, role="admin", tenant_id=OTHER)
        s.commit()
        tokens = {n: auth_svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("boss", boss))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    monkeypatch.setattr(audit, "ENABLED", True)
    monkeypatch.setattr(audit, "_open_session", maker)
    agent_limits._TABLE_SEEN.clear()
    agent_limits._TABLE_WARNED.clear()
    return TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker


@pytest.fixture()
def env(monkeypatch):
    yield _build(monkeypatch)
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture()
def env_no_limits_table(monkeypatch):
    yield _build(monkeypatch, limits_table=False)
    app.dependency_overrides.pop(get_db, None)


def _limits(maker, agents=10, versions=5, tenant=DEFAULT_TENANT_ID):
    with maker() as s:
        s.execute(sa_tenant_agent_config.insert().values(tenant_id=tenant, max_agents=agents, max_versions_per_agent=versions))
        s.commit()


def _new_agent(client, h, name="Sales Bot"):
    r = client.post(A, json={"name": name}, headers=h["admin"])
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _publish(client, h, agent_id, notes=None):
    return client.post(f"{A}/{agent_id}/versions", json={"notes": notes}, headers=h["admin"])


def _audit_actions(maker):
    with maker() as s:
        return [a for (a,) in s.execute(select(AppAuditLog.action).order_by(AppAuditLog.occurred_at)).all() if a.startswith("agent.")]  # the request log rows (api.post, ...) are not under test


def _history(maker, agent_id):
    """One of every kind of row that belongs to the agent: the ones that must stay and the ones that must go."""
    aid = uuid.UUID(agent_id)
    ids = {}
    with maker() as s:
        s.add(AgentVersion(agent_id=aid, tenant_id=DEFAULT_TENANT_ID, version_number=1, snapshot={}))
        kb = KnowledgeBase(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, name="Docs", client="c")
        s.add(kb)
        s.flush()
        s.add(AgentKnowledgeBase(agent_id=aid, collection_id=kb.id, tenant_id=DEFAULT_TENANT_ID))
        phone = PhoneNumber(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, number="+911234567890", label="L", agent_id=aid)
        s.add(phone)
        s.flush()
        s.add(AgentRoutingRule(agent_id=aid, phone_number_id=phone.id, tenant_id=DEFAULT_TENANT_ID, direction="outbound"))
        scenario = RegressionScenario(id=uuid.uuid4(), agent_id=aid, tenant_id=DEFAULT_TENANT_ID, name="s", caller_input="hi", expected_outcome="ok")
        s.add(scenario)
        s.flush()
        run = RegressionRun(id=uuid.uuid4(), agent_id=aid, tenant_id=DEFAULT_TENANT_ID, pass_count=0, fail_count=0)
        s.add(run)
        s.flush()
        s.add(RegressionRunResult(run_id=run.id, scenario_id=scenario.id, tenant_id=DEFAULT_TENANT_ID, scenario_name_snapshot="s", result="pass", actual_reply="ok", reason="ok"))
        call = Call(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, agent_id=aid, direction="outbound", started_at=datetime.now(timezone.utc), disposition="completed", breach_tags=[])
        s.add(call)
        campaign = Campaign(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, name="Diwali", agent_id=aid, window_days=["mon"], status="completed", audience_tags=[])
        s.add(campaign)
        s.add(ScheduledCall(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, agent_id=aid, phone="+919999999999", scheduled_at=datetime.now(timezone.utc)))
        chat = PlaygroundSession(id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, agent_id=aid, messages=[{"role": "user", "content": "hi"}])
        s.add(chat)
        usage = CallUsage(
            id=uuid.uuid4(), tenant_id=DEFAULT_TENANT_ID, agent_id=aid, started_by="user", is_test=True, direction="test",
            started_at=datetime.now(timezone.utc),
        )
        s.add(usage)
        s.commit()
        ids.update(call=call.id, campaign=campaign.id, chat=chat.id, usage=usage.id, kb=kb.id, phone=phone.id)
    return ids


# ------------------------------------------------------------------------------- the Recycle bin


def test_delete_moves_an_agent_to_the_bin_and_restore_brings_it_back(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    assert client.delete(f"{A}/{aid}", headers=h["admin"]).status_code == 204
    assert [a["id"] for a in client.get(A, headers=h["admin"]).json()["agents"]] == []
    bin_ = client.get(A, params={"trash": "true"}, headers=h["admin"]).json()
    assert [a["id"] for a in bin_["agents"]] == [aid] and bin_["agents"][0]["deletedAt"] is not None
    assert client.get(f"{A}/{aid}", headers=h["admin"]).status_code == 404
    r = client.post(f"{A}/{aid}/restore", headers=h["admin"])
    assert r.status_code == 200 and r.json()["id"] == aid and r.json()["deletedAt"] is None
    assert [a["id"] for a in client.get(A, headers=h["admin"]).json()["agents"]] == [aid]
    assert client.get(A, params={"trash": "true"}, headers=h["admin"]).json()["agents"] == []


def test_only_an_agent_in_the_bin_can_be_restored_or_deleted_permanently(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    assert client.post(f"{A}/{aid}/restore", headers=h["admin"]).status_code == 404  # not in the bin
    assert client.delete(f"{A}/{aid}/permanent", headers=h["admin"]).status_code == 404  # a working agent is never deleted for good in one click
    assert client.delete(f"{A}/{uuid.uuid4()}/permanent", headers=h["admin"]).status_code == 404
    with maker() as s:
        assert s.get(Agent, uuid.UUID(aid)) is not None


def test_permanent_delete_removes_the_agent_and_keeps_every_call_campaign_and_chat(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    ids = _history(maker, aid)
    client.delete(f"{A}/{aid}", headers=h["admin"])
    assert client.delete(f"{A}/{aid}/permanent", headers=h["admin"]).status_code == 204
    with maker() as s:
        assert s.get(Agent, uuid.UUID(aid)) is None
        # gone with the agent
        assert s.scalar(select(AgentVersion).where(AgentVersion.agent_id == uuid.UUID(aid))) is None
        assert s.scalar(select(AgentKnowledgeBase)) is None
        assert s.scalar(select(AgentRoutingRule)) is None
        assert s.scalar(select(RegressionScenario)) is None and s.scalar(select(RegressionRun)) is None and s.scalar(select(RegressionRunResult)) is None
        # stays, with an empty agent
        assert s.get(Call, ids["call"]).agent_id is None
        assert s.get(Campaign, ids["campaign"]).agent_id is None
        assert s.get(PlaygroundSession, ids["chat"]).agent_id is None and s.get(PlaygroundSession, ids["chat"]).messages
        assert s.get(CallUsage, ids["usage"]).agent_id is None
        assert s.scalar(select(ScheduledCall.agent_id)) is None and s.scalar(select(ScheduledCall.id)) is not None
        assert s.get(PhoneNumber, ids["phone"]).agent_id is None  # the number itself stays
        assert s.get(KnowledgeBase, ids["kb"]) is not None  # the collection stays, only the link went
    audit_names = _audit_actions(maker)
    assert audit_names == ["agent.created", "agent.deleted", "agent.purged"]


def test_history_shows_deleted_agent_after_the_row_is_gone_and_the_name_while_in_the_bin(env):
    client, h, maker = env
    aid = _new_agent(client, h, name="Sales Bot")
    ids = _history(maker, aid)
    client.delete(f"{A}/{aid}", headers=h["admin"])
    campaigns = client.get("/api/campaigns", headers=h["admin"]).json()
    assert [c["agentName"] for c in campaigns["campaigns"]] == ["Sales Bot (Deleted)"]
    client.delete(f"{A}/{aid}/permanent", headers=h["admin"])
    campaigns = client.get("/api/campaigns", headers=h["admin"]).json()
    assert [(c["agentName"], c["agentId"]) for c in campaigns["campaigns"]] == [("Deleted agent", None)]
    call = client.get(f"/api/calls/{ids['call']}", headers=h["admin"])
    assert call.status_code == 200 and call.json()["agentName"] == "Deleted agent" and call.json()["agentId"] is None


def test_another_company_cannot_restore_or_purge_your_agent(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    ids = _history(maker, aid)
    client.delete(f"{A}/{aid}", headers=h["admin"])
    assert client.post(f"{A}/{aid}/restore", headers=h["boss"]).status_code == 404
    assert client.delete(f"{A}/{aid}/permanent", headers=h["boss"]).status_code == 404
    assert client.get(A, params={"trash": "true"}, headers=h["boss"]).json()["agents"] == []
    with maker() as s:
        assert s.get(Agent, uuid.UUID(aid)) is not None and s.get(Call, ids["call"]).agent_id == uuid.UUID(aid)


def test_a_purge_that_fails_leaves_everything_as_it_was(env, monkeypatch):
    client, h, maker = env
    aid = _new_agent(client, h)
    ids = _history(maker, aid)
    client.delete(f"{A}/{aid}", headers=h["admin"])

    def boom(*a, **k):
        raise RuntimeError("database went away")

    monkeypatch.setattr(agent_purge, "delete", boom)
    failing = TestClient(app, raise_server_exceptions=False)
    assert failing.delete(f"{A}/{aid}/permanent", headers=h["admin"]).status_code == 500
    with maker() as s:
        assert s.get(Agent, uuid.UUID(aid)) is not None
        assert s.get(Call, ids["call"]).agent_id == uuid.UUID(aid)
        assert s.scalar(select(AgentRoutingRule)) is not None  # rolled back with the rest


# ------------------------------------------------------------------------------- the agent limit


def test_a_company_cannot_create_more_agents_than_its_limit_and_the_bin_does_not_count(env):
    client, h, maker = env
    _limits(maker, agents=2)
    first = _new_agent(client, h, "A1")
    _new_agent(client, h, "A2")
    r = client.post(A, json={"name": "A3"}, headers=h["admin"])
    assert r.status_code == 409 and r.json()["detail"]["code"] == "agent_limit_reached"
    assert "at most 2 agents" in r.json()["detail"]["message"]
    client.delete(f"{A}/{first}", headers=h["admin"])  # to the bin: frees a place
    assert client.post(A, json={"name": "A3"}, headers=h["admin"]).status_code == 201
    # the bin agent cannot come back while the company is full
    r = client.post(f"{A}/{first}/restore", headers=h["admin"])
    assert r.status_code == 409 and r.json()["detail"]["code"] == "agent_limit_reached"
    with maker() as s:
        assert s.get(Agent, uuid.UUID(first)).deleted_at is not None


def test_no_row_means_the_defaults_and_another_company_has_its_own_count(env):
    client, h, maker = env
    body = client.get(f"{A}/limits", headers=h["admin"]).json()
    assert body == {"enforced": True, "maxAgents": 10, "maxVersionsPerAgent": 5, "agentsUsed": 0}
    _limits(maker, agents=1, tenant=OTHER)
    _new_agent(client, h)
    assert client.get(f"{A}/limits", headers=h["admin"]).json()["agentsUsed"] == 1
    assert client.get(f"{A}/limits", headers=h["boss"]).json() == {"enforced": True, "maxAgents": 1, "maxVersionsPerAgent": 5, "agentsUsed": 0}


def test_the_limits_table_missing_means_nothing_is_enforced(env_no_limits_table):
    client, h, maker = env_no_limits_table
    for n in range(12):
        _new_agent(client, h, f"A{n}")
    assert client.get(f"{A}/limits", headers=h["admin"]).json() == {"enforced": False, "maxAgents": None, "maxVersionsPerAgent": None, "agentsUsed": 12}
    aid = _new_agent(client, h, "last")
    for n in range(8):
        assert _publish(client, h, aid).status_code == 201


def test_a_company_above_its_limit_keeps_its_agents(env):
    client, h, maker = env
    ids = [_new_agent(client, h, f"A{n}") for n in range(3)]
    _limits(maker, agents=1)  # the platform lowered it afterwards
    assert client.get(A, headers=h["admin"]).json()["total"] == 3
    assert client.post(A, json={"name": "more"}, headers=h["admin"]).status_code == 409
    assert client.patch(f"{A}/{ids[0]}", json={"name": "renamed"}, headers=h["admin"]).status_code == 200  # editing is not blocked


# ------------------------------------------------------------------------------- the version limit


def test_a_full_agent_cannot_publish_until_an_old_version_is_deleted(env):
    client, h, maker = env
    _limits(maker, versions=3)
    aid = _new_agent(client, h)
    other = _new_agent(client, h, "Other")
    for _ in range(3):
        assert _publish(client, h, aid).status_code == 201
    r = _publish(client, h, aid)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "version_limit_reached" and "3 versions" in r.json()["detail"]["message"]
    assert _publish(client, h, other).status_code == 201  # the count is per agent
    assert client.delete(f"{A}/{aid}/versions/1", headers=h["admin"]).status_code == 204
    r = _publish(client, h, aid)
    assert r.status_code == 201 and r.json()["versionNumber"] == 4
    nums = [v["versionNumber"] for v in client.get(f"{A}/{aid}/versions", headers=h["admin"]).json()["versions"]]
    assert nums == [4, 3, 2]


def _numbers(client, h, agent_id):
    return [v["versionNumber"] for v in client.get(f"{A}/{agent_id}/versions", headers=h["admin"]).json()["versions"]]


def _replace(client, h, agent_id, numbers):
    return client.post(f"{A}/{agent_id}/versions", json={"replaceVersions": numbers}, headers=h["admin"])


def test_a_confirmed_publish_at_the_limit_replaces_the_oldest_version(env):
    client, h, maker = env
    _limits(maker, versions=3)
    aid = _new_agent(client, h)
    for _ in range(3):
        _publish(client, h, aid)
    r = _replace(client, h, aid, [2])  # not the oldest: nothing happens
    assert r.status_code == 409 and r.json()["detail"]["code"] == "version_list_changed"
    assert _numbers(client, h, aid) == [3, 2, 1]
    r = _replace(client, h, aid, [1])
    assert r.status_code == 201 and r.json()["versionNumber"] == 4 and r.json()["isLive"]
    assert _numbers(client, h, aid) == [4, 3, 2]
    assert "agent.version_deleted" in _audit_actions(maker)


def test_the_oldest_version_is_replaced_even_when_it_is_live(env):
    client, h, maker = env
    _limits(maker, versions=1)
    aid = _new_agent(client, h)
    _publish(client, h, aid)
    r = _replace(client, h, aid, [1])
    assert r.status_code == 201 and r.json()["versionNumber"] == 2 and r.json()["isLive"]
    assert _numbers(client, h, aid) == [2]


def test_nothing_is_deleted_when_the_agent_is_under_the_limit(env):
    client, h, maker = env
    _limits(maker, versions=3)
    aid = _new_agent(client, h)
    _publish(client, h, aid)
    assert _replace(client, h, aid, [1]).status_code == 201
    assert _numbers(client, h, aid) == [2, 1]


def test_the_live_version_cannot_be_deleted_and_a_missing_one_is_404(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    _publish(client, h, aid)
    _publish(client, h, aid)  # v2 is live
    r = client.delete(f"{A}/{aid}/versions/2", headers=h["admin"])
    assert r.status_code == 409 and r.json()["detail"]["code"] == "live_version_protected"
    assert client.delete(f"{A}/{aid}/versions/9", headers=h["admin"]).status_code == 404
    assert client.delete(f"{A}/{aid}/versions/1", headers=h["admin"]).status_code == 204
    client.post(f"{A}/{aid}/versions/2/revert", headers=h["admin"])
    assert [v["isLive"] for v in client.get(f"{A}/{aid}/versions", headers=h["admin"]).json()["versions"]] == [True]


def test_another_company_cannot_delete_a_version(env):
    client, h, maker = env
    aid = _new_agent(client, h)
    _publish(client, h, aid)
    _publish(client, h, aid)
    assert client.delete(f"{A}/{aid}/versions/1", headers=h["boss"]).status_code == 404
    with maker() as s:
        assert s.scalar(select(AgentVersion).where(AgentVersion.version_number == 1)) is not None


def test_audit_rows_name_the_agent_and_hold_no_personal_data(env):
    client, h, maker = env
    aid = _new_agent(client, h, "Sales Bot")
    _publish(client, h, aid)
    _publish(client, h, aid)
    client.delete(f"{A}/{aid}/versions/1", headers=h["admin"])
    client.delete(f"{A}/{aid}", headers=h["admin"])
    client.post(f"{A}/{aid}/restore", headers=h["admin"])
    client.delete(f"{A}/{aid}", headers=h["admin"])
    client.delete(f"{A}/{aid}/permanent", headers=h["admin"])
    assert _audit_actions(maker) == [
        "agent.created", "agent.published", "agent.published", "agent.version_deleted", "agent.deleted", "agent.restored", "agent.deleted", "agent.purged",
    ]
    with maker() as s:
        purged = s.scalar(select(AppAuditLog).where(AppAuditLog.action == "agent.purged"))
        assert purged.entity_id == aid and purged.details["name"] == "Sales Bot"


# ------------------------------------------------------------------------------- the migration


def test_the_migration_is_one_step_on_the_chain():
    import pathlib

    path = pathlib.Path(__file__).resolve().parents[1] / "alembic" / "versions" / "f6a2c8d0b479_agent_delete_keeps_history.py"
    source = path.read_text(encoding="utf-8")
    assert 'revision: str = "f6a2c8d0b479"' in source and 'down_revision: Union[str, None] = "e5f1b7d4a368"' in source
    for table in ("campaigns", "playground_sessions", "calls", "scheduled_calls", "phone_numbers"):
        assert f'"{table}"' in source
    assert "SET NULL" in source
