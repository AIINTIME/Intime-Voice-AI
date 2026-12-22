"""Stored per-call consumption (db_change.md section 22): the rows the collector builds, who started the call, and the save itself.

The save runs against an in-memory SQLite database that holds only the tables it touches (Postgres-only column types elsewhere
cannot be created there). The real-database behaviour of the migration is checked on a scratch PostgreSQL, see PRD.md.
"""

import asyncio
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Column, MetaData, Table, create_engine, select, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.livekit import worker
from app.livekit.call_usage_log import CallUsageLog, role_hints
from app.models.call import Call
from app.models.call_usage import CallUsage, CallUsageItem
from app.models.scheduled_call import ScheduledCall
from app.models.tenant import Tenant
from app.models.user import User
from app.services import call_usage_store as store
from app.tenant_guard import ACTOR_KEY, TENANT_KEY

BACKEND = Path(__file__).resolve().parent.parent
T1, T2 = uuid.uuid4(), uuid.uuid4()
NOW = datetime(2026, 12, 4, 10, 0, 0, tzinfo=timezone.utc)


# ---------------------------------------------------------------- helpers

def _llm(provider="OpenAI", model="gpt-4o", prompt=100, completion=10, cached=0, cancelled=False):
    return SimpleNamespace(
        type="llm_metrics", metadata=SimpleNamespace(model_provider=provider, model_name=model), request_id="r", speech_id="s",
        prompt_tokens=prompt, completion_tokens=completion, prompt_cached_tokens=cached, cache_creation_tokens=0, reasoning_tokens=0,
        cancelled=cancelled, ttft=0.3, duration=1.0, tokens_per_second=20.0,  # the older handler reads these three too
    )


def _stt(provider="Deepgram", model="nova-3", seconds=5.0, tokens=0):
    return SimpleNamespace(
        type="stt_metrics", metadata=SimpleNamespace(model_provider=provider, model_name=model), request_id="r",
        audio_duration=seconds, input_tokens=tokens, output_tokens=0, streamed=True, duration=1.0,
    )


def _tts(provider="ElevenLabs", model="flash", chars=50, seconds=4.0):
    return SimpleNamespace(
        type="tts_metrics", metadata=SimpleNamespace(model_provider=provider, model_name=model), request_id="r", speech_id="s",
        characters_count=chars, audio_duration=seconds, input_tokens=0, output_tokens=0, cancelled=False, ttfb=0.2, duration=1.0,
    )


def _usage_with_all():
    log = CallUsageLog()
    for m in (_llm(), _llm(), _llm("Anthropic", "claude-sonnet-5", prompt=40, completion=5), _stt(), _stt(seconds=2.5), _tts()):
        log.record("c", m)
    return log


# ---------------------------------------------------------------- the rows the collector builds

def test_rows_have_one_entry_per_service_provider_and_model():
    rows = _usage_with_all().rows()
    keys = [(r["service"], r["provider"], r["model"]) for r in rows]
    assert keys == [
        ("llm", "Anthropic", "claude-sonnet-5"), ("llm", "OpenAI", "gpt-4o"), ("stt", "Deepgram", "nova-3"), ("tts", "ElevenLabs", "flash"),
    ]
    openai = next(r for r in rows if r["provider"] == "OpenAI")
    assert (openai["requests"], openai["input_tokens"], openai["output_tokens"]) == (2, 200, 20)
    assert openai["audio_seconds"] is None and openai["characters"] is None


def test_stt_and_tts_token_columns_are_empty_unless_the_plugin_reported_them():
    stt, tts = (r for r in _usage_with_all().rows() if r["service"] in ("stt", "tts"))
    assert (stt["input_tokens"], stt["output_tokens"], stt["audio_seconds"]) == (None, None, 7.5)
    assert (tts["input_tokens"], tts["characters"], tts["audio_seconds"]) == (None, 50, 4.0)
    log = CallUsageLog()
    log.record("c", _stt(tokens=30))
    (row,) = log.rows()
    assert row["input_tokens"] == 30  # a reported 0 would be a real 0; here the plugin did report


def test_a_call_with_no_usage_gives_no_rows():
    assert CallUsageLog().rows() == []


def test_role_is_primary_fallback_or_other_from_the_session_instances():
    hints = {"llm": [("OpenAI", "gpt-4o"), ("Anthropic", "claude-sonnet-5")], "stt": [("Deepgram", "nova-3")]}
    rows = _usage_with_all().rows(hints)
    roles = {(r["service"], r["provider"]): r["role"] for r in rows}
    assert roles == {("llm", "OpenAI"): "primary", ("llm", "Anthropic"): "fallback", ("stt", "Deepgram"): "primary", ("tts", "ElevenLabs"): "other"}
    assert {r["role"] for r in _usage_with_all().rows()} == {"other"}  # no hints at all: nothing is guessed


def _instance(provider, model):
    return SimpleNamespace(metrics_metadata=SimpleNamespace(model_provider=provider, model_name=model))


def test_role_hints_read_the_fallback_adapters_instance_lists():
    session = SimpleNamespace(
        llm=SimpleNamespace(_llm_instances=[_instance("OpenAI", "gpt-4o"), _instance("Anthropic", "claude sonnet")]),
        stt=_instance("Deepgram", "nova-3"),  # no fallback: the component itself is the one instance
        tts=None,
    )
    assert role_hints(session) == {"llm": [("OpenAI", "gpt-4o"), ("Anthropic", "claude_sonnet")], "stt": [("Deepgram", "nova-3")]}


def test_role_hints_never_raise_on_an_odd_session():
    class Broken:
        @property
        def llm(self):
            raise RuntimeError("no llm yet")

    assert role_hints(Broken()) == {}
    assert role_hints(object()) == {}


def test_crosscheck_match_is_true_false_or_none():
    log = _usage_with_all()
    items = [
        SimpleNamespace(type="llm_usage", input_tokens=240, output_tokens=25, input_cached_tokens=0),
        SimpleNamespace(type="stt_usage", audio_duration=7.5),
        SimpleNamespace(type="tts_usage", characters_count=50, audio_duration=4.0),
    ]
    assert log.crosscheck_match(SimpleNamespace(model_usage=items)) is True
    items[0].input_tokens = 999
    assert log.crosscheck_match(SimpleNamespace(model_usage=items)) is False
    assert log.crosscheck_match(None) is None


# ---------------------------------------------------------------- who started the call

@pytest.mark.parametrize(
    "is_test, direction, user, expected",
    [
        (True, "test", uuid.uuid4(), "user"),  # a logged-in person pressed Test
        (True, "test", None, "external_user"),  # the public landing-page demo: no logged-in person
        (False, "inbound", None, "external_user"),  # a caller rang in
        (False, "inbound", uuid.uuid4(), "external_user"),  # inbound is always external, whatever the row says
        (False, "outbound", uuid.uuid4(), "user"),  # manual, scheduled, bulk or campaign call with a known person
        (False, "outbound", None, "system"),  # an API key, or a row from before the creator was saved
    ],
)
def test_started_by_follows_the_agreed_rules(is_test, direction, user, expected):
    assert store.resolve_started_by(is_test=is_test, direction=direction, user_id=user) == expected


# ---------------------------------------------------------------- the save, against SQLite

@pytest.fixture()
def maker(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (Tenant.__table__, User.__table__, CallUsage.__table__, CallUsageItem.__table__):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None and "gen_random_uuid" in str(col.server_default.arg):
                col.server_default = None
    # stand-ins for the parent tables the usage row points at; only the columns the save reads
    Table("calls", md, Column("id", UUID(as_uuid=True), primary_key=True), Column("tenant_id", UUID(as_uuid=True)),
          Column("contact_id", UUID(as_uuid=True)), Column("placed_by_user_id", UUID(as_uuid=True)))
    Table("contacts", md, Column("id", UUID(as_uuid=True), primary_key=True))
    Table("agents", md, Column("id", UUID(as_uuid=True), primary_key=True))
    md.create_all(engine)
    session_maker = sessionmaker(bind=engine)
    monkeypatch.setattr(store, "SessionLocal", session_maker)
    with session_maker() as s:
        s.add_all([Tenant(id=T1, name="Acme", slug="acme", status="active"), Tenant(id=T2, name="Beta", slug="beta", status="active")])
        s.commit()
    return session_maker


def _user(maker, tenant_id):
    uid = uuid.uuid4()
    with maker() as s:
        s.add(User(id=uid, tenant_id=tenant_id, email=f"{uid.hex}@x.test", name="n", role="user", is_active=True, subscribed=False))
        s.commit()
    return uid


def _call_row(maker, tenant_id, *, contact=None, placed_by=None):
    cid = uuid.uuid4()
    with maker() as s:
        s.execute(text("INSERT INTO calls (id, tenant_id, contact_id, placed_by_user_id) VALUES (:i, :t, :c, :p)"),
                  {"i": cid.hex, "t": tenant_id.hex, "c": contact.hex if contact else None, "p": placed_by.hex if placed_by else None})
        s.commit()
    return cid


SNAP = {
    "agent_id": uuid.uuid4(), "tenant_id": T1, "llm_primary": "openai-gpt-4o", "llm_fallback": "claude-sonnet-5",
    "stt_primary": "deepgram", "stt_fallback": None, "tts_primary": "elevenlabs", "tts_fallback": "cartesia",
}


def _save(**over):
    args = dict(
        usage_id=uuid.uuid4(), tenant_id=T1, is_test=False, direction="outbound", call_id=None, test_user_id=None,
        started_at=NOW, ended_at=NOW + timedelta(seconds=150), agent_snapshot=SNAP,
        items=_usage_with_all().rows({"llm": [("OpenAI", "gpt-4o"), ("Anthropic", "claude-sonnet-5")]}), crosscheck_match=True,
    )
    args.update(over)
    return args, store.save_call_usage(**args)


def test_a_real_outbound_call_is_saved_with_its_person_contact_and_items(maker):
    user, contact = _user(maker, T1), uuid.uuid4()
    call = _call_row(maker, T1, contact=contact, placed_by=user)
    args, ok = _save(call_id=call, usage_id=call)
    assert ok is True
    with maker() as s:
        row = s.get(CallUsage, call)
        assert (row.tenant_id, row.user_id, row.started_by, row.call_id, row.contact_id) == (T1, user, "user", call, contact)
        assert (row.is_test, row.direction, row.duration_sec, row.crosscheck_match) == (False, "outbound", 150, True)
        assert (row.llm_primary, row.llm_fallback, row.tts_fallback) == ("openai-gpt-4o", "claude-sonnet-5", "cartesia")
        items = s.scalars(select(CallUsageItem).where(CallUsageItem.call_usage_id == call)).all()
    assert len(items) == 4 and {i.tenant_id for i in items} == {T1}
    roles = {(i.service, i.provider): i.role for i in items}
    assert roles[("llm", "OpenAI")] == "primary" and roles[("llm", "Anthropic")] == "fallback"  # a fallback call has two LLM rows


def test_an_inbound_call_is_external_user_with_no_person(maker):
    call = _call_row(maker, T1, contact=uuid.uuid4())
    _, ok = _save(call_id=call, usage_id=call, direction="inbound")
    assert ok
    with maker() as s:
        row = s.get(CallUsage, call)
    assert (row.started_by, row.user_id, row.direction) == ("external_user", None, "inbound")


def test_an_outbound_call_with_no_known_person_is_system(maker):
    call = _call_row(maker, T1)
    _save(call_id=call, usage_id=call)
    with maker() as s:
        row = s.get(CallUsage, call)
    assert (row.started_by, row.user_id) == ("system", None)


def test_a_test_call_has_no_call_id_and_the_person_who_started_it(maker):
    user = _user(maker, T1)
    usage_id = uuid.uuid4()
    _, ok = _save(usage_id=usage_id, is_test=True, direction="test", test_user_id=user)
    assert ok
    with maker() as s:
        row = s.get(CallUsage, usage_id)
    assert (row.is_test, row.call_id, row.contact_id, row.user_id, row.started_by, row.direction) == (True, None, None, user, "user", "test")


def test_the_public_demo_test_call_is_external_user(maker):
    usage_id = uuid.uuid4()
    _save(usage_id=usage_id, is_test=True, direction="test", test_user_id=None)
    with maker() as s:
        row = s.get(CallUsage, usage_id)
    assert (row.user_id, row.started_by) == (None, "external_user")


def test_a_person_from_another_company_is_never_stored(maker):
    stranger = _user(maker, T2)
    usage_id = uuid.uuid4()
    _save(usage_id=usage_id, is_test=True, direction="test", test_user_id=stranger)
    with maker() as s:
        row = s.get(CallUsage, usage_id)
    assert row.user_id is None and row.started_by == "external_user"


def test_a_call_row_of_another_company_is_not_used(maker):
    other = _call_row(maker, T2, contact=uuid.uuid4(), placed_by=_user(maker, T2))
    usage_id = uuid.uuid4()
    _save(usage_id=usage_id, call_id=other)
    with maker() as s:
        row = s.get(CallUsage, usage_id)
    assert (row.call_id, row.contact_id, row.user_id, row.started_by) == (None, None, None, "system")


def test_a_call_that_reported_nothing_still_saves_its_header(maker):
    usage_id = uuid.uuid4()
    _, ok = _save(usage_id=usage_id, is_test=True, direction="test", items=[], crosscheck_match=None)
    assert ok
    with maker() as s:
        assert s.get(CallUsage, usage_id).crosscheck_match is None
        assert s.scalars(select(CallUsageItem)).all() == []


def test_a_failed_save_returns_false_and_never_raises(maker):
    args, ok = _save()
    assert ok
    again = store.save_call_usage(**args)  # the same id twice: the database refuses the second
    assert again is False


def test_the_database_allows_only_the_agreed_words(maker):
    with maker() as s:
        s.add(CallUsage(id=uuid.uuid4(), tenant_id=T1, started_by="robot", direction="test", started_at=NOW))
        with pytest.raises(IntegrityError):
            s.commit()


def test_the_usage_snapshot_copies_the_agent_and_never_raises():
    agent = SimpleNamespace(id=uuid.uuid4(), tenant_id=T1, llm_primary="a", llm_fallback=None, stt_primary="b", stt_fallback="c",
                            tts_primary_voice="d", tts_fallback_voice="")
    snap = store.usage_snapshot(agent)
    assert (snap["tenant_id"], snap["llm_primary"], snap["llm_fallback"], snap["tts_primary"], snap["tts_fallback"]) == (T1, "a", None, "d", None)
    assert store.usage_snapshot(None)["agent_id"] is None


# ---------------------------------------------------------------- the schema and the migration

def test_the_migration_is_the_single_head_after_the_support_merge():
    scripts = ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini")))
    # The Super Admin chain sits on our head: tenant AI defaults, then the access items and caps, then the Agent Studio buttons,
    # then the drop of the unused tenant_ai_defaults table, then the support tickets CHECK constraints, then the knowledge bases
    # recycle bin, then leads (CRM cards) and automatic follow-up, then the soft delete of tools (deleted_at, removed_at), then the
    # consents table (renamed from user_consents, with tenant_id and the retention choice), then agent config limits widened,
    # then the per-kind Recycle Bin setting, then a deleted contact keeping its call history, then phone_numbers.deleted_at,
    # then sa_telephony_providers, then the purchase details on phone_numbers (provider_ref, purchased_at, price).
    assert scripts.get_heads() == ["s7a1c9e5d468"]  # agents Enhancements columns, the chain's current tip
    assert scripts.get_revision("s7a1c9e5d468").down_revision == "r6f0b8d4e357"  # knowledge_bases.kb_revision (Knowledge Base search cache)
    assert scripts.get_revision("r6f0b8d4e357").down_revision == "q5e9a7c3b246"  # sa_tenant_concurrent_calls (Super Admin)
    assert scripts.get_revision("q5e9a7c3b246").down_revision == "p4d8f6b2a135"  # phone_numbers.provider_id
    assert scripts.get_revision("p4d8f6b2a135").down_revision == "o3c7e5a9f024"  # phone_number_purchase_details
    assert scripts.get_revision("o3c7e5a9f024").down_revision == "m3d9f5b1c068"  # sa_audit_log: telephony_cred_viewed (Super Admin)
    assert scripts.get_revision("m3d9f5b1c068").down_revision == "l2c8e4a0f957"  # sa_telephony_providers.concurrent_calls (Super Admin)
    assert scripts.get_revision("l2c8e4a0f957").down_revision == "n2b6d4f8a913"  # sa_telephony_providers
    assert scripts.get_revision("n2b6d4f8a913").down_revision == "k5a9c1e3b748"  # calls partial index for the data retention job
    assert scripts.get_revision("k5a9c1e3b748").down_revision == "k1f7b3c5d924"  # users.role test_admin (Super Admin), on sa_tenant_data_retention
    assert scripts.get_revision("h8c4e0f2d691").down_revision == "a8d2f6c4e193"  # calls.recording_storage on phone_numbers.deleted_at
    assert scripts.get_revision("a8d2f6c4e193").down_revision == "f3c6b8a1d947"  # a deleted contact keeps its call/scheduled-call history
    assert scripts.get_revision("f3c6b8a1d947").down_revision == "e2a7c4f9b315"  # recycle_bin_settings
    assert scripts.get_revision("e2a7c4f9b315").down_revision == "g7b3d9e1c580"  # agent config limits widened (50 agents, 50 versions defaults)
    assert scripts.get_revision("g7b3d9e1c580").down_revision == "f6a2c8d0b479"  # an agent deleted for good keeps its history
    assert scripts.get_revision("f6a2c8d0b479").down_revision == "e5f1b7d4a368"  # the storage choice on consents
    assert scripts.get_revision("e5f1b7d4a368").down_revision == "d4e0a6c3f257"
    assert scripts.get_revision("d4e0a6c3f257").down_revision == "c3d9f5b2e146"
    assert scripts.get_revision("a1b7d3f9c024").down_revision == "e4c9a7b1d205"
    assert scripts.get_revision("e4c9a7b1d205").down_revision == "k3f8a2c9d716"
    assert scripts.get_revision("k3f8a2c9d716").down_revision == "y9f5b1d3e847"
    assert scripts.get_revision("y9f5b1d3e847").down_revision == "x8e4a0c2d596f"
    assert scripts.get_revision("x8e4a0c2d596f").down_revision == "z0a6c2e4f718"
    assert scripts.get_revision("z0a6c2e4f718").down_revision == "y9f5b1d3e607"
    assert scripts.get_revision("y9f5b1d3e607").down_revision == "8121b65dfe16"
    assert scripts.get_revision("8121b65dfe16").down_revision == "w7d3f9b1c485"
    assert scripts.get_revision("w7d3f9b1c485").down_revision == "v6c2e8a0d374"


def test_the_new_columns_are_nullable_links_to_users_and_are_not_the_reserved_creator_name():
    for model, column in ((Call, "placed_by_user_id"), (ScheduledCall, "scheduled_by_user_id")):
        col = model.__table__.c[column]
        (fk,) = col.foreign_keys
        assert col.nullable is True and fk.target_fullname == "users.id" and fk.ondelete == "SET NULL"
        assert "created_by_user_id" not in model.__table__.c  # that name changes who may see a record


def test_the_usage_tables_are_tenant_scoped_and_hold_no_personal_data():
    for model in (CallUsage, CallUsageItem):
        col = model.__table__.c.tenant_id
        (fk,) = col.foreign_keys
        assert col.nullable is False and fk.ondelete == "RESTRICT"
    forbidden = {"name", "phone", "email", "transcript", "prompt", "caller_name", "caller_phone", "api_key"}
    assert not forbidden & set(CallUsage.__table__.c.keys())
    assert not forbidden & set(CallUsageItem.__table__.c.keys())


# ---------------------------------------------------------------- the creation sites save the person

def test_a_queued_call_remembers_who_scheduled_it():
    from app.routers import scheduled_calls as sc

    person = uuid.uuid4()
    db = MagicMock()
    db.info = {TENANT_KEY: T1, ACTOR_KEY: person}
    result, _ = sc.dial_or_queue(
        db, agent_id=uuid.uuid4(), from_number="+91", phone="+911234567890", contact_id=None, caller_name="x",
        immediate=False, scheduled_at=NOW, dialed_this_request=0,
    )
    (added,) = [c.args[0] for c in db.add.call_args_list]
    assert isinstance(added, ScheduledCall) and added.scheduled_by_user_id == person
    assert result.status == "scheduled"


def test_an_api_key_queue_has_no_person():
    from app.routers import scheduled_calls as sc

    db = MagicMock()
    db.info = {TENANT_KEY: T1}  # an API key binds a tenant and no user
    sc.dial_or_queue(
        db, agent_id=uuid.uuid4(), from_number="+91", phone="+911234567890", contact_id=None, caller_name="x",
        immediate=False, scheduled_at=NOW, dialed_this_request=0,
    )
    assert db.add.call_args_list[0].args[0].scheduled_by_user_id is None


def test_a_manual_outbound_call_row_carries_the_logged_in_person(monkeypatch):
    from app.routers import outbound
    from app.services.api_keys import CallCaller

    person = uuid.uuid4()
    added = []
    db = MagicMock()
    db.add.side_effect = added.append
    db.refresh.side_effect = lambda c: setattr(c, "id", uuid.uuid4())
    monkeypatch.setattr(outbound, "_session", lambda caller: db)
    monkeypatch.setattr(outbound, "reap_stale_active_call", lambda d: None)
    monkeypatch.setattr(outbound, "reserve_call_slot", lambda d: True)
    outbound._reserve_and_create_call(CallCaller(tenant_id=T1, user_id=person), None)
    outbound._reserve_and_create_call(CallCaller(tenant_id=T1, user_id=None), None)  # an API key
    assert [c.placed_by_user_id for c in added] == [person, None]


def test_the_campaign_runner_stamps_the_campaigns_creator_on_each_call():
    source = (BACKEND / "app" / "services" / "campaign_runner.py").read_text(encoding="utf-8")
    assert "placed_by_user_id=c.created_by_user_id" in source


def test_bulk_calls_queued_above_the_threshold_remember_who_uploaded_them():
    source = (BACKEND / "app" / "routers" / "bulk_calls.py").read_text(encoding="utf-8")
    assert "scheduled_by_user_id=ctx.user.id" in source


# ---------------------------------------------------------------- the test call carries the person to the worker

def test_the_worker_reads_the_test_user_from_the_job_metadata():
    person = uuid.uuid4()
    assert worker._test_user_id_from_job_metadata(json.dumps({"test_agent_id": str(uuid.uuid4()), "test_user_id": str(person)})) == person
    for bad in (None, "", "not json", "{}", json.dumps({"test_user_id": "not-a-uuid"}), json.dumps({"test_agent_id": str(uuid.uuid4())})):
        assert worker._test_user_id_from_job_metadata(bad) is None


@pytest.mark.parametrize("passes_user", [True, False])
def test_the_test_room_metadata_carries_the_user_only_when_there_is_one(monkeypatch, passes_user):
    from app.routers import agents

    sent = []
    lk = SimpleNamespace(room=SimpleNamespace(create_room=AsyncMock(side_effect=lambda req: sent.append(req))), aclose=AsyncMock())
    monkeypatch.setattr(agents.livekit_dispatch, "_require_configured", lambda: None)
    monkeypatch.setattr(agents.livekit_dispatch, "build_lk_api", lambda: lk)
    monkeypatch.setattr(settings, "livekit_url", "wss://livekit.test")  # CI has no backend/.env, so the URL must be set here
    monkeypatch.setattr(settings, "livekit_api_key", "key")
    monkeypatch.setattr(settings, "livekit_api_secret", "s" * 40)
    agent_id, person = uuid.uuid4(), uuid.uuid4()
    asyncio.run(agents.build_test_call_token(agent_id, user_id=person if passes_user else None))
    meta = json.loads(sent[0].agents[0].metadata)
    assert meta["test_agent_id"] == str(agent_id)
    assert ("test_user_id" in meta) is passes_user and (meta.get("test_user_id") == str(person) if passes_user else True)


def test_the_logged_in_test_endpoint_passes_its_user(monkeypatch):
    from app.routers import agents

    person = uuid.uuid4()
    seen = {}

    from app.schemas.agent_version import TestCallTokenResponse

    async def fake(agent_id, **kw):
        seen.update(kw)
        return TestCallTokenResponse(url="u", token="token", room_name="r")

    monkeypatch.setattr(agents, "build_test_call_token", fake)
    monkeypatch.setattr(agents, "get_scoped", lambda db, model, rid, ctx: SimpleNamespace(echo_cancellation=False))
    ctx = SimpleNamespace(user=SimpleNamespace(id=person), is_view_only=lambda key: False)
    out = asyncio.run(agents.create_test_call_token(uuid.uuid4(), db=MagicMock(), ctx=ctx))
    assert out.token == "token"
    assert out.echo_cancellation is False  # the agent's Echo Cancellation setting goes to the browser test panel
    assert seen == {"user_id": person}


# ---------------------------------------------------------------- the switch controls the log lines only; the save is always on

class _FakeSession:
    """Collects the handlers attach_call_diagnostics registers, so a test can fire a metrics event by hand."""

    def __init__(self, usage=None, llm=None):
        self.handlers = {}
        self.usage = usage
        self.llm = llm

    def on(self, event):
        def deco(fn):
            self.handlers[event] = fn
            return fn

        return deco


def _fire(session, metrics):
    session.handlers["metrics_collected"](SimpleNamespace(metrics=metrics))


def _run_call(log_lines, caplog):
    """One call's worth of reports through the real handler, then the real end-of-call step."""
    from app.livekit import agent_session

    caplog.set_level(logging.INFO)
    log = CallUsageLog(log_lines=log_lines)
    session = _FakeSession()
    agent_session.attach_call_diagnostics(session, "c1", usage_log=log)
    for m in (_llm(), _llm(), _stt(), _tts()):
        _fire(session, m)
    payload = worker._finish_usage(log, "c1", session)
    return log, payload


def test_with_the_switch_on_the_lines_are_printed_and_the_rows_are_built(caplog):
    _, payload = _run_call(True, caplog)
    assert caplog.text.count("CALL_USAGE_EVENT") == 4
    assert "CALL_USAGE_FINAL_BEGIN" in caplog.text and "CALL_USAGE_FINAL_END" in caplog.text
    assert [r["service"] for r in payload["items"]] == ["llm", "stt", "tts"]


def test_with_the_switch_off_nothing_is_printed_but_the_rows_are_still_built(caplog):
    _, payload = _run_call(False, caplog)
    assert "CALL_USAGE" not in caplog.text  # no event line, no final block
    assert "LIVEKIT_METRIC llm" in caplog.text  # the older metric lines are not part of this switch
    assert [r["service"] for r in payload["items"]] == ["llm", "stt", "tts"]
    assert payload["items"][0]["requests"] == 2 and payload["items"][0]["input_tokens"] == 200


def test_the_rows_are_identical_whether_the_lines_are_printed_or_not(caplog):
    _, on = _run_call(True, caplog)
    _, off = _run_call(False, caplog)
    assert on == off


def test_the_end_of_call_step_works_when_setup_failed_before_a_session_existed(caplog):
    caplog.set_level(logging.INFO)
    payload = worker._finish_usage(CallUsageLog(log_lines=False), "c1", None)
    assert payload == {"items": [], "crosscheck_match": None}


def test_a_session_whose_usage_cannot_be_read_still_gives_the_rows(caplog):
    class Broken:
        @property
        def usage(self):
            raise RuntimeError("no usage")

    log = CallUsageLog(log_lines=False)
    log.record("c1", _llm())
    payload = worker._finish_usage(log, "c1", Broken())
    assert len(payload["items"]) == 1 and payload["crosscheck_match"] is None


def test_the_collector_logs_by_default_so_the_older_log_tests_are_unchanged():
    assert CallUsageLog().log_lines is True and CallUsageLog(log_lines=False).log_lines is False


def test_the_worker_always_creates_the_collector_and_only_the_log_lines_follow_the_switch():
    source = (BACKEND / "app" / "livekit" / "worker.py").read_text(encoding="utf-8")
    assert "usage_log = CallUsageLog(log_lines=settings.consumption_logging_enabled)" in source
    assert "if settings.consumption_logging_enabled:\n                usage_log" not in source.replace("\r\n", "\n")  # no longer gates the collector
    assert "if usage_log.log_lines:" in source and "usage_snapshot = call_usage_store.usage_snapshot(agent_row)" in source
    assert "usage_payload = _finish_usage(usage_log, call_id, live_session)" in source


# ---------------------------------------------------------------- the worker saves after the call is finalized

def test_the_worker_saves_usage_after_finalizing_the_call():
    source = (BACKEND / "app" / "livekit" / "worker.py").read_text(encoding="utf-8")
    built = source.index("usage_payload = _finish_usage(")
    finalize = source.index("finalize_livekit_call,\n")
    save = source.index("call_usage_store.save_call_usage,")
    stop_recording = source.index("await stop_call_recording(recording_egress_id, call_id)")
    assert built < finalize < save < stop_recording  # finalize frees the call slot, so a slow save can never delay it
    assert "if usage_payload is not None and usage_snapshot.get(\"tenant_id\") is not None:" in source
