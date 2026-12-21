"""Tests for Developers → API Keys (the public /api/v1 API), Audit Logs and MCP: key hashing and scope
enforcement, the management endpoints, the MCP token wall, and the server-side tool-group switches.
Mock-based (no real DB / network); a live end-to-end check runs separately.
"""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.mcp_server import groups as mg
from app.mcp_server import server as mcp_srv
from app.models.api_key import ApiKey
from app.routers import developer_api_keys as dev_keys
from app.routers import developer_mcp as dev_mcp
from app.routers import public_v1
from app.schemas.base import CamelModel  # noqa: F401  (import keeps the camelCase base loaded for response models)
from app.services import api_keys as ak
from app.services import public_data


def _key(**kw) -> ApiKey:
    defaults = dict(
        id=uuid.uuid4(), name="CRM Sync", key_prefix="vops_live_abcd", key_hash="h", scopes=["read:calls"],
        created_by="Admin", created_at=datetime.now(timezone.utc), last_used_at=None, revoked_at=None,
    )
    defaults.update(kw)
    k = ApiKey()
    for a, v in defaults.items():
        setattr(k, a, v)
    return k


def _request(method="GET", path="/api/v1/calls"):
    return SimpleNamespace(client=SimpleNamespace(host="203.0.113.7"), method=method, url=SimpleNamespace(path=path))


# =============================================================================== key basics


def test_generated_keys_are_prefixed_unique_and_long():
    a, b = ak.generate_key(), ak.generate_key()
    assert a.startswith("vops_live_") and a != b and len(a) > 40


def test_only_a_hash_is_stored_and_the_prefix_is_short():
    db = MagicMock()
    row, raw = ak.create_key(db, name="x", scopes=["read:calls", "read:calls", "read:agents"], created_by="Admin")
    assert row.key_hash == ak.hash_key(raw) and raw not in row.key_hash
    assert row.key_prefix == raw[:14] and len(row.key_prefix) == 14
    assert row.scopes == ["read:agents", "read:calls"]  # de-duplicated and sorted
    assert all(raw not in str(v) for v in (row.name, row.key_prefix, row.key_hash, row.scopes))
    db.add.assert_called_once()
    db.commit.assert_called_once()


def test_extract_key_accepts_bearer_and_x_api_key_only():
    assert ak.extract_key("Bearer abc123", None) == "abc123"
    assert ak.extract_key("bearer abc123", None) == "abc123"
    assert ak.extract_key(None, "  k  ") == "k"
    assert ak.extract_key("Basic abc", None) is None
    assert ak.extract_key("Bearer ", None) is None
    assert ak.extract_key(None, None) is None


def test_unavailable_scopes_are_not_grantable():
    assert "write:campaigns" in ak.SCOPES and "write:campaigns" not in ak.available_scopes()
    assert {"read:calls", "read:contacts", "read:agents", "write:agents", "read:compliance", "write:calls"} <= set(ak.available_scopes())


# =============================================================================== enforcement


def _call_dep(scope, key_row, *, authorization="Bearer vops_live_x", x_api_key=None, now_found=True):
    db = _db()
    db.scalar.return_value = key_row if now_found else None
    dep = ak.require_scope(scope)
    return db, dep(_request(), db, authorization, x_api_key)


def test_missing_key_is_401_with_a_hint():
    with pytest.raises(HTTPException) as e:
        ak.require_scope("read:calls")(_request(), MagicMock(), None, None)
    assert e.value.status_code == 401 and e.value.headers["WWW-Authenticate"] == "Bearer"


def test_unknown_key_is_401():
    with pytest.raises(HTTPException) as e:
        _call_dep("read:calls", None, now_found=False)
    assert e.value.status_code == 401


def test_revoked_key_is_401_even_though_it_exists():
    with pytest.raises(HTTPException) as e:
        _call_dep("read:calls", _key(revoked_at=datetime.now(timezone.utc)))
    assert e.value.status_code == 401


@pytest.fixture
def audit_on(monkeypatch):
    """The audit log is off in unit tests (tests/conftest.py); these tests are about the row `write_audit` adds, so it is on."""
    from app.services import audit

    monkeypatch.setattr(audit, "ENABLED", True)


def _db():
    db = MagicMock()
    db.info = {}  # a real Session has this dict; the company is read from it
    return db


def test_key_without_the_scope_is_403_and_audited(audit_on):
    db = _db()
    db.scalar.return_value = _key(scopes=["read:contacts"])
    with pytest.raises(HTTPException) as e:
        ak.require_scope("read:calls")(_request(), db, "Bearer vops_live_x", None)
    assert e.value.status_code == 403 and "read:calls" in e.value.detail
    row = db.add.call_args.args[0]
    assert (row.outcome, row.actor_type, row.actor_label, row.action) == ("refused", "api_key", "CRM Sync", "api.call")
    assert row.entity_type == "api_key" and row.reason == "missing scope read:calls"
    db.commit.assert_called()


def test_authorised_request_returns_the_key_updates_last_used_and_audits(audit_on):
    key = _key(scopes=["read:calls"], last_used_at=None)
    db, returned = _call_dep("read:calls", key)
    assert returned is key and key.last_used_at is not None
    row = db.add.call_args.args[0]
    assert (row.outcome, row.action, row.entity_id) == ("success", "api.call", str(key.id))
    assert row.source_ip == "203.0.0.0/16"  # stored masked (audit.mask_ip), never the full address


def test_last_used_is_throttled_so_every_request_isnt_a_write():
    recent = datetime.now(timezone.utc) - timedelta(seconds=10)
    key = _key(last_used_at=recent)
    _call_dep("read:calls", key)
    assert key.last_used_at == recent  # untouched inside the 60s window

    old = datetime.now(timezone.utc) - timedelta(minutes=5)
    key2 = _key(last_used_at=old)
    _call_dep("read:calls", key2)
    assert key2.last_used_at > old


def test_every_public_route_is_guarded_by_the_right_scope():
    expected = {
        ("GET", "/api/v1/calls"): "read:calls",
        ("GET", "/api/v1/calls/{call_id}"): "read:calls",
        ("POST", "/api/v1/calls"): "write:calls",
        ("GET", "/api/v1/contacts"): "read:contacts",
        ("GET", "/api/v1/contacts/{contact_id}"): "read:contacts",
        ("GET", "/api/v1/agents"): "read:agents",
        ("GET", "/api/v1/agents/{agent_id}"): "read:agents",
        ("PATCH", "/api/v1/agents/{agent_id}/status"): "write:agents",
        ("GET", "/api/v1/compliance/breaches"): "read:compliance",
    }
    actual = {}
    for route in public_v1.router.routes:
        scopes = [getattr(d.dependency, "required_scope", None) for d in route.dependencies]
        assert any(scopes), f"{route.path} has no scope guard"
        for method in route.methods:
            actual[(method, route.path)] = next(s for s in scopes if s)
    assert actual == expected


def test_changing_an_agents_status(monkeypatch):
    monkeypatch.setattr(public_v1.access_service, "company_item_caps", lambda db, tenant_id: frozenset())
    db = MagicMock()
    agent = SimpleNamespace(id=uuid.uuid4(), tenant_id=uuid.uuid4(), deleted_at=None, status="draft", name="A", type="inbound", client=None, industry=None,
                            languages=[], primary_language=None, realtime_engine="livekit", created_at=None, updated_at=None)
    db.get.return_value = agent
    out = public_v1.set_agent_status(agent.id, public_v1.AgentStatusBody(status="paused"), db=db)
    assert agent.status == "paused" and out["status"] == "paused"

    agent.deleted_at = datetime.now(timezone.utc)
    with pytest.raises(HTTPException) as e:
        public_v1.set_agent_status(agent.id, public_v1.AgentStatusBody(status="active"), db=db)
    assert e.value.status_code == 404


def test_the_developer_api_cannot_change_status_while_publish_is_view_only(monkeypatch):
    """The platform lowered Publish and Unpublish to View for this company: the API key route is a way in too, so it is closed."""
    from app.models.catalogue import ACTION_PUBLISH

    monkeypatch.setattr(public_v1.access_service, "company_item_caps", lambda db, tenant_id: frozenset({ACTION_PUBLISH}))
    db = MagicMock()
    agent = SimpleNamespace(id=uuid.uuid4(), tenant_id=uuid.uuid4(), deleted_at=None, status="draft")
    db.get.return_value = agent
    with pytest.raises(HTTPException) as e:
        public_v1.set_agent_status(agent.id, public_v1.AgentStatusBody(status="active"), db=db)
    assert e.value.status_code == 403 and "Publish" in e.value.detail
    assert agent.status == "draft"


# =============================================================================== data exposure


def test_agents_never_expose_prompts_or_provider_settings():
    a = SimpleNamespace(id=uuid.uuid4(), name="Riya", type="outbound", status="active", client="HIT", industry="Education",
                        languages=["Hindi"], primary_language="Hindi", realtime_engine="livekit", created_at=None, updated_at=None,
                        system_prompt="SECRET PROMPT", llm_primary="gpt", tts_primary_voice="v")
    out = public_data.agent_out(a)
    assert "SECRET PROMPT" not in str(out) and not {"systemPrompt", "llmPrimary", "ttsPrimaryVoice"} & set(out)


def test_call_lists_say_a_transcript_exists_but_never_include_it():
    call = SimpleNamespace(id=uuid.uuid4(), direction="outbound", disposition="completed", started_at=None, ended_at=None, duration_sec=5,
                           breach_tags=["rude"], extracted_data={"a": 1}, recording_url="k.mp3", transcript=[{"content": "private words"}],
                           ad_hoc_caller_name="Asha", ad_hoc_caller_phone="+91")
    out = public_data.call_summary(call, None, None)
    assert out["hasTranscript"] and out["hasRecording"] and "private words" not in str(out)
    assert (out["contactName"], out["breachTags"]) == ("Asha", ["rude"])


def test_page_size_is_capped():
    assert public_data.clamp_limit(10_000) == public_data.MAX_PAGE and public_data.clamp_limit(0) == 1


# =============================================================================== management API


def test_creating_a_key_validates_and_returns_the_full_key_once():
    db = MagicMock()
    db.refresh.side_effect = lambda o: [setattr(o, "id", uuid.uuid4()), setattr(o, "created_at", datetime.now(timezone.utc))]
    out = dev_keys.create_api_key(dev_keys.ApiKeyCreate(name="  CRM  ", scopes=["read:calls"], created_by="Mainak"), db=db)
    assert out.full_key.startswith("vops_live_") and out.key.key_prefix == out.full_key[:14]
    assert out.key.name == "CRM" and out.key.status == "active" and out.key.created_by == "Mainak"
    assert out.full_key not in out.key.model_dump_json()  # the key object itself never carries the secret


@pytest.mark.parametrize(
    "name,scopes",
    [("", ["read:calls"]), ("   ", ["read:calls"]), ("x" * 101, ["read:calls"]), ("ok", []), ("ok", ["read:everything"]), ("ok", ["write:campaigns"])],
)
def test_creating_a_key_rejects_bad_input(name, scopes):
    with pytest.raises(HTTPException) as e:
        dev_keys.create_api_key(dev_keys.ApiKeyCreate(name=name, scopes=scopes), db=MagicMock())
    assert e.value.status_code == 422


def test_revoking_is_permanent_and_idempotent():
    k = _key()
    db = MagicMock()
    db.get.return_value = k
    first = dev_keys.revoke_api_key(k.id, db=db)
    stamp = k.revoked_at
    assert first.status == "revoked" and stamp is not None
    dev_keys.revoke_api_key(k.id, db=db)
    assert k.revoked_at == stamp  # second revoke doesn't move the timestamp

    db.get.return_value = None
    with pytest.raises(HTTPException) as e:
        dev_keys.revoke_api_key(uuid.uuid4(), db=db)
    assert e.value.status_code == 404


def test_listing_includes_the_scope_catalog_with_availability():
    db = MagicMock()
    db.scalars.return_value.all.return_value = [_key()]
    res = dev_keys.list_api_keys(db=db)
    by_value = {s.value: s for s in res.scopes}
    assert by_value["read:calls"].available and not by_value["write:campaigns"].available
    assert res.keys[0].key_prefix == "vops_live_abcd"


# =============================================================================== MCP connections


class FakeDb:
    """Just enough Session for the connection endpoints: add/get/commit/refresh over one in-memory table."""

    def __init__(self):
        self.rows: dict = {}

    def add(self, obj):
        obj.id = uuid.uuid4()
        obj.created_at = datetime.now(timezone.utc)
        obj.rotated_at = obj.last_used_at = obj.revoked_at = None
        self.rows[obj.id] = obj

    def get(self, _model, key):
        return self.rows.get(key)

    def commit(self):
        pass

    def refresh(self, _obj):
        pass


def _create(db, name="Cursor", groups=()):
    return dev_mcp.create_connection(dev_mcp.McpConnectionCreate(name=name, groups=list(groups)), db=db)


def test_a_new_connection_gets_its_own_token_shown_once_and_no_groups_by_default():
    db = FakeDb()
    created = _create(db)
    row = db.rows[created.connection.id]
    assert created.token.startswith("vops_mcp_") and created.connection.token_prefix == created.token[:13]
    assert created.token not in (row.token_hash + row.token_prefix) and row.token_hash == mg.hash_token(created.token)
    assert created.connection.groups == [] and created.connection.status == "active"
    assert created.token not in created.connection.model_dump_json()  # the listing shape never carries the token
    other = _create(db, name="Claude Code", groups=["agents"])
    assert other.token != created.token and other.connection.groups == ["agents"]


def test_connection_validation_rejects_unknown_groups_and_blank_names():
    db = FakeDb()
    with pytest.raises(HTTPException) as e:
        _create(db, groups=["nope"])
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        _create(db, name="   ")
    assert e.value.status_code == 422
    assert db.rows == {}  # nothing half-created


def test_groups_and_name_can_be_changed_per_connection():
    db = FakeDb()
    a, b = _create(db, "A", ["calls"]), _create(db, "B", ["calls"])
    out = dev_mcp.update_connection(a.connection.id, dev_mcp.McpConnectionUpdate(groups=["agents", "compliance"], name=" Renamed "), db=db)
    assert out.groups == ["agents", "compliance"] and out.name == "Renamed"
    assert db.rows[b.connection.id].groups == ["calls"]  # B untouched
    with pytest.raises(HTTPException) as e:
        dev_mcp.update_connection(a.connection.id, dev_mcp.McpConnectionUpdate(groups=["nope"]), db=db)
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        dev_mcp.update_connection(uuid.uuid4(), dev_mcp.McpConnectionUpdate(name="x"), db=db)
    assert e.value.status_code == 404


def test_rotation_replaces_the_token_and_revoke_is_permanent_and_idempotent():
    db = FakeDb()
    c = _create(db, "A", ["calls"])
    row = db.rows[c.connection.id]
    rotated = dev_mcp.rotate_connection(c.connection.id, db=db)
    assert rotated.token != c.token and row.token_hash == mg.hash_token(rotated.token) != mg.hash_token(c.token)
    assert row.rotated_at is not None and row.groups == ["calls"]  # groups survive rotation

    first = dev_mcp.revoke_connection(c.connection.id, db=db)
    stamp = row.revoked_at
    again = dev_mcp.revoke_connection(c.connection.id, db=db)
    assert first.status == again.status == "revoked" and row.revoked_at == stamp
    for call in (lambda: dev_mcp.rotate_connection(c.connection.id, db=db), lambda: dev_mcp.update_connection(c.connection.id, dev_mcp.McpConnectionUpdate(name="x"), db=db)):
        with pytest.raises(HTTPException) as e:
            call()
        assert e.value.status_code == 409


def test_the_catalog_and_endpoint_are_served():
    request = SimpleNamespace(base_url="http://localhost:8000/")
    db = MagicMock()
    db.execute.return_value.all.return_value = []
    db.scalars.return_value.all.return_value = []
    cfg = dev_mcp.get_mcp_config(request, db=db)
    assert {g.key for g in cfg.groups} == set(mg.GROUPS) and cfg.connections == []
    assert cfg.endpoint_url == "http://localhost:8000/mcp"


# =============================================================================== MCP server


async def _drive(app, path, headers=None):
    """Runs one HTTP request through an ASGI app, returning (status, body)."""
    sent = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "path": path, "headers": [(k.encode(), v.encode()) for k, v in (headers or {}).items()], "method": "POST"}
    await app(scope, receive, send)
    status = next(m["status"] for m in sent if m["type"] == "http.response.start")
    body = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return status, body


@pytest.mark.asyncio
async def test_mcp_endpoint_demands_the_bearer_token(monkeypatch):
    reached = []

    async def inner(scope, receive, send):
        reached.append(scope["path"])
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    app = mcp_srv.McpTokenAuth(inner)
    monkeypatch.setattr(mcp_srv, "_token_valid", lambda t: t == "good-token")

    assert (await _drive(app, "/mcp"))[0] == 401
    assert (await _drive(app, "/mcp", {"authorization": "Bearer wrong"}))[0] == 401
    assert (await _drive(app, "/mcp", {"authorization": "Basic good-token"}))[0] == 401
    assert reached == []
    assert (await _drive(app, "/mcp", {"authorization": "Bearer good-token"}))[0] == 200
    assert (await _drive(app, "/mcp/sub", {"authorization": "Bearer good-token"}))[0] == 200
    assert reached == ["/mcp", "/mcp/sub"]
    assert (await _drive(app, "/somewhere-else"))[0] == 200  # only /mcp is guarded here; the SDK app 404s the rest


@pytest.fixture
def mcp_env(monkeypatch):
    audits = []
    db = MagicMock()
    monkeypatch.setattr(mcp_srv, "SessionLocal", lambda: db)
    monkeypatch.setattr(mcp_srv, "write_audit", lambda db_, **kw: audits.append(kw))
    conn = SimpleNamespace(id=uuid.uuid4(), name="Cursor", groups=[], last_used_at=None, tenant_id=uuid.uuid4())
    state = {"conn": conn}
    monkeypatch.setattr(mcp_srv, "_bearer_token", lambda ctx: "tok")
    monkeypatch.setattr(mcp_srv, "find_active_connection", lambda db_, raw: state["conn"] if raw == "tok" else None)
    return SimpleNamespace(audits=audits, state=state, conn=conn, db=db)


@pytest.mark.asyncio
async def test_a_disabled_tool_group_is_refused_on_the_server_and_audited(mcp_env, monkeypatch):
    monkeypatch.setattr(public_data, "list_calls", MagicMock(side_effect=AssertionError("must not run")))
    with pytest.raises(ValueError, match="isn't enabled for the 'Cursor' connection"):
        await mcp_srv.list_calls(None)
    assert [(a["action"], a.get("status", "ok")) for a in mcp_env.audits] == [("list_calls", "denied")]
    assert mcp_env.audits[0]["label"] == "Cursor · Unknown MCP client" and mcp_env.audits[0]["actor_id"] == str(mcp_env.conn.id)


@pytest.mark.asyncio
async def test_an_enabled_group_runs_caps_results_and_audits(mcp_env, monkeypatch):
    mcp_env.conn.groups = ["calls"]
    seen = {}

    def fake(db, **kw):
        seen.update(kw)
        return [{"id": "c1"}], 1

    monkeypatch.setattr(public_data, "list_calls", fake)
    out = await mcp_srv.list_calls(None, limit=5000, disposition="failed")
    assert out == {"calls": [{"id": "c1"}], "total": 1}
    assert seen["limit"] == mcp_srv.MAX_RESULTS and seen["disposition"] == "failed"
    assert [(a["action"], a.get("status", "ok")) for a in mcp_env.audits] == [("list_calls", "ok")]

    # a group that's on doesn't unlock the others
    with pytest.raises(ValueError, match="'contacts' tool group isn't enabled"):
        await mcp_srv.search_contacts(None, query="x")


@pytest.mark.asyncio
async def test_tool_errors_are_audited_and_bad_ids_are_rejected_before_any_query(mcp_env, monkeypatch):
    mcp_env.conn.groups = ["calls", "agents"]
    monkeypatch.setattr(public_data, "list_calls", MagicMock(side_effect=RuntimeError("db down")))
    with pytest.raises(RuntimeError):
        await mcp_srv.list_calls(None)
    assert mcp_env.audits[-1]["status"] == "error" and "db down" in mcp_env.audits[-1]["detail"]

    queries = MagicMock(side_effect=AssertionError("a malformed id must never reach a query"))
    monkeypatch.setattr(public_data, "get_call", queries)
    with pytest.raises(ValueError, match="valid call id"):
        await mcp_srv.get_call(None, "not-a-uuid")
    queries.assert_not_called()
    # ...and it is still an audited attempt, not a silent one
    assert mcp_env.audits[-1]["status"] == "error" and "valid call id" in mcp_env.audits[-1]["detail"]

    monkeypatch.setattr(public_data, "get_agent", lambda db, aid: None)
    with pytest.raises(ValueError, match="Agent not found"):
        await mcp_srv.get_agent(None, str(uuid.uuid4()))


@pytest.mark.asyncio
async def test_transcripts_are_only_returned_when_asked_for(mcp_env, monkeypatch):
    mcp_env.conn.groups = ["calls"]
    captured = {}

    def fake_get(db, cid, *, include_transcript, include_recording):
        captured.update(include_transcript=include_transcript, include_recording=include_recording)
        return {"id": str(cid)}

    monkeypatch.setattr(public_data, "get_call", fake_get)
    await mcp_srv.get_call(None, str(uuid.uuid4()))
    assert captured == {"include_transcript": False, "include_recording": False}
    await mcp_srv.get_call(None, str(uuid.uuid4()), include_transcript=True)
    assert captured == {"include_transcript": True, "include_recording": False}  # never a recording link over MCP


def test_the_server_registers_only_read_only_tools():
    import asyncio

    names = {t.name for t in asyncio.run(mcp_srv.mcp.list_tools())}
    assert names == {"list_calls", "get_call", "search_contacts", "get_contact", "list_agents", "get_agent", "list_regression_runs", "list_breaches", "list_scheduled_calls"}
    assert not any(n.startswith(("create_", "update_", "delete_", "set_", "start_", "place_")) for n in names)


@pytest.mark.asyncio
async def test_each_connection_only_gets_its_own_groups_and_changes_apply_at_once(mcp_env, monkeypatch):
    monkeypatch.setattr(public_data, "list_calls", lambda db, **kw: ([], 0))
    monkeypatch.setattr(public_data, "list_agents", lambda db, **kw: ([], 0))
    mcp_env.conn.groups = ["calls"]
    await mcp_srv.list_calls(None)
    with pytest.raises(ValueError, match="'agents' tool group"):
        await mcp_srv.list_agents(None)
    mcp_env.conn.groups = ["agents"]  # an admin edits the groups in the UI: next call, no reconnect
    await mcp_srv.list_agents(None)
    with pytest.raises(ValueError, match="'calls' tool group"):
        await mcp_srv.list_calls(None)
    assert mcp_env.conn.last_used_at is not None
    assert all(a["label"].startswith("Cursor · ") for a in mcp_env.audits)


@pytest.mark.asyncio
async def test_a_revoked_connection_is_cut_off_mid_session(mcp_env, monkeypatch):
    monkeypatch.setattr(public_data, "list_calls", MagicMock(side_effect=AssertionError("must not run")))
    mcp_env.conn.groups = ["calls"]
    mcp_env.state["conn"] = None  # revoked/rotated away since the session opened
    with pytest.raises(ValueError, match="no longer valid"):
        await mcp_srv.list_calls(None)
    assert [(a["action"], a["status"]) for a in mcp_env.audits] == [("list_calls", "denied")]
