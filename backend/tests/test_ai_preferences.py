"""Settings > Model & AI Preferences: what each company may use comes from the Super Admin's allocation tables, the Admin only
picks from that list, and a new agent starts with the saved choice.

Proves: Admin only; each tenant sees only its own allocations; a switched-off provider, an inactive or deprecated model and an
expired period hide a model; a provider with several allocated models shows each one; the gpt-oss models map to Groq; a model
with no mapping is skipped and logged; a choice outside the allocation is refused; a saved choice that is later withdrawn is
flagged, not changed; limits come from sa_tenant_agent_config (none when there is no row); new agents inherit only what is
still allocated and never override a value the caller sent. SQLite stands in for PostgreSQL; the sa_* tables are created from
app/models/sa_registry.py."""

import logging
import os
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import DefaultClause, MetaData, create_engine, select, text, update  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.database import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import sa_registry as sr  # noqa: E402
from app.models.access import Page, ResourceAssignment, SubPage, TenantPageAccess, UserPageAccess  # noqa: E402
from app.models.ai_defaults import TenantAiDefault  # noqa: E402
from app.models.tenant import DEFAULT_TENANT_ID, Tenant  # noqa: E402
from app.models.user import AuthIdentity, RefreshToken, User  # noqa: E402
from app.routers import agents as agents_router  # noqa: E402
from app.services import ai_id_map, ai_preferences  # noqa: E402
from app.services import auth as svc  # noqa: E402

PW = "correct horse"
A = DEFAULT_TENANT_ID
B = uuid.uuid4()
NOW = datetime.now(timezone.utc)


def ids(body, kind):
    return [o["id"] for o in body[kind]["options"]]


def labels(body, kind):
    return [o["label"] for o in body[kind]["options"]]


def _insert(s, table, **values):
    s.execute(table.insert().values(**values))


def _seed(s):
    """Two companies, a small registry, and what each company was given."""
    llm = {}
    for code, name, active in (("google", "Google", True), ("groq", "Groq", True), ("anthropic", "Anthropic", True), ("openai", "OpenAI", False)):
        llm[code] = uuid.uuid4()
        _insert(s, sr.sa_llm_providers, id=llm[code], provider_code=code, display_name=name, is_active=active, sort_order=len(llm))

    def llm_model(provider, code, name, active=True, deprecated=False):
        mid = uuid.uuid4()
        _insert(s, sr.sa_llm_models, id=mid, provider_id=llm[provider], model_code=code, display_name=name, is_active=active, is_deprecated=deprecated, sort_order=0)
        return mid

    gemini = llm_model("google", "gemini-2.5-flash", "Gemini 2.5 Flash")
    gptoss = llm_model("groq", "openai/gpt-oss-120b", "openai/gpt-oss-120b")
    claude = llm_model("anthropic", "claude-sonnet-5", "Claude Sonnet 5")
    unknown = llm_model("google", "gemini-9-future", "Gemini 9")
    old = llm_model("google", "claude-haiku-4-5", "Old model", deprecated=True)

    def provider_alloc(table, tenant, provider, on=True):
        _insert(s, table, tenant_id=tenant, provider_id=provider, is_enabled=on)

    def llm_alloc(tenant, model, provider, on=True, **period):
        _insert(s, sr.sa_tenant_llm_allocations, tenant_id=tenant, model_id=model, provider_id=llm[provider], is_enabled=on, **period)

    for prov, on in (("google", True), ("groq", True), ("anthropic", False)):
        provider_alloc(sr.sa_tenant_llm_provider_allocations, A, llm[prov], on)
    llm_alloc(A, gemini, "google")
    llm_alloc(A, gptoss, "groq")
    llm_alloc(A, claude, "anthropic")  # its provider is switched off for A: hidden
    llm_alloc(A, unknown, "google")  # no mapping: skipped
    llm_alloc(A, old, "google")  # deprecated: hidden
    provider_alloc(sr.sa_tenant_llm_provider_allocations, B, llm["anthropic"], True)
    llm_alloc(B, claude, "anthropic")

    def speech(kind, providers, models, p_alloc, m_alloc):
        prov_ids = {}
        for order, (name, active) in enumerate(providers, 1):
            prov_ids[name] = uuid.uuid4()
            _insert(p_alloc[0], p_alloc[1], id=prov_ids[name], display_name=name, is_active=active, sort_order=order)
        model_ids = {}
        for provider, code, display, active in models:
            model_ids[(provider, code)] = uuid.uuid4()
            _insert(m_alloc[0], m_alloc[1], id=model_ids[(provider, code)], provider_id=prov_ids[provider], model_code=code, display_name=display, is_active=active, is_deprecated=False, sort_order=0)
        return prov_ids, model_ids

    stt_p, stt_m = speech(
        "stt",
        [("Cartesia", True), ("Sarvam", True), ("ElevenLabs", True), ("OpenAI", True)],
        [
            ("Cartesia", "ink-whisper", "ink-whisper", True),
            ("Cartesia", "ink-2", "ink-2", True),
            ("Sarvam", "saaras:v3", "saaras:v3", True),
            ("ElevenLabs", "no model provided", "no model provided", True),
            ("OpenAI", "whisper-1", "whisper-1", False),  # inactive in the Super Admin: hidden
        ],
        (s, sr.sa_stt_providers),
        (s, sr.sa_stt_models),
    )
    for name in ("Cartesia", "Sarvam", "ElevenLabs", "OpenAI"):
        _insert(s, sr.sa_tenant_stt_provider_allocations, tenant_id=A, provider_id=stt_p[name], is_enabled=True)
    for key in stt_m:
        _insert(s, sr.sa_tenant_stt_allocations, tenant_id=A, model_id=stt_m[key], provider_id=stt_p[key[0]], is_enabled=True)
    _insert(s, sr.sa_tenant_stt_provider_allocations, tenant_id=B, provider_id=stt_p["Sarvam"], is_enabled=True)
    _insert(s, sr.sa_tenant_stt_allocations, tenant_id=B, model_id=stt_m[("Sarvam", "saaras:v3")], provider_id=stt_p["Sarvam"], is_enabled=True)

    tts_p, tts_m = speech(
        "tts",
        [("Deepgram", True), ("ElevenLabs", True)],
        [
            ("Deepgram", "aura-2-thalia-en", "aura-2-thalia-en", True),
            ("ElevenLabs", "eleven_flash_v2_5", "eleven_flash_v2_5", True),
            ("ElevenLabs", "eleven_v3_conversational", "eleven_v3_conversational", True),
        ],
        (s, sr.sa_tts_providers),
        (s, sr.sa_tts_models),
    )
    for name in ("Deepgram", "ElevenLabs"):
        _insert(s, sr.sa_tenant_tts_provider_allocations, tenant_id=A, provider_id=tts_p[name], is_enabled=True)
    for key in tts_m:
        _insert(s, sr.sa_tenant_tts_allocations, tenant_id=A, model_id=tts_m[key], provider_id=tts_p[key[0]], is_enabled=True)

    _insert(s, sr.sa_tenant_agent_config, tenant_id=A, max_agents=5, max_versions_per_agent=3)  # B has no row
    return SimpleNamespace(llm_gemini=gemini, llm_claude=claude, stt_models=stt_m, tts_models=tts_m)


@pytest.fixture()
def env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    md = MetaData()
    for table in (
        Tenant.__table__, User.__table__, Page.__table__, TenantPageAccess.__table__, SubPage.__table__, UserPageAccess.__table__,
        ResourceAssignment.__table__, AuthIdentity.__table__, RefreshToken.__table__, TenantAiDefault.__table__,
    ):
        copy = table.to_metadata(md)
        for col in copy.columns:
            if col.server_default is not None:
                arg = str(col.server_default.arg)
                if "gen_random_uuid" in arg:
                    col.server_default = None
                elif "::uuid" in arg:
                    col.server_default = DefaultClause(text(arg.replace("::uuid", "")))
    md.create_all(engine)
    sr.sa_metadata.create_all(engine)
    maker = sessionmaker(bind=engine)

    with maker() as s:
        s.add(Tenant(id=A, name="Intime IT Services", slug="intime-it-services", status="active"))
        s.add(Tenant(id=B, name="Acme Corp", slug="acme-corp", status="active"))
        s.commit()
        admin = svc.create_password_user(s, email="admin@x.com", name="Admin", password=PW, role="admin", tenant_id=A)
        ann = svc.create_password_user(s, email="ann@x.com", name="Ann", password=PW, tenant_id=A)
        boss = svc.create_password_user(s, email="boss@acme.com", name="Boss", password=PW, role="admin", tenant_id=B)
        s.commit()
        seeded = _seed(s)
        s.commit()
        tokens = {n: svc.issue_tokens(s, u).access_token for n, u in (("admin", admin), ("ann", ann), ("boss", boss))}
        s.commit()

    def per_request_session():
        with maker() as s:
            yield s

    app.dependency_overrides[get_db] = per_request_session
    monkeypatch.setattr(ai_preferences, "_count_agents", lambda db, tenant_id: 3 if tenant_id == A else 0)
    yield TestClient(app), {k: {"Authorization": f"Bearer {v}"} for k, v in tokens.items()}, maker, seeded
    app.dependency_overrides.pop(get_db, None)


URL = "/api/settings/model-ai"


# ---------------------------------------------------------------- who may use it


def test_only_an_admin_may_use_it(env):
    client, h, _, _ = env
    assert client.get(URL, headers=h["ann"]).status_code == 403
    assert client.put(URL, json={"kind": "llm", "primary": "gemini-2.5-flash"}, headers=h["ann"]).status_code == 403
    assert client.get(URL).status_code in (401, 403)


# ---------------------------------------------------------------- what a company may use


def test_a_company_sees_exactly_its_own_allocations(env):
    client, h, _, _ = env
    body = client.get(URL, headers=h["admin"]).json()
    assert ids(body, "llm") == ["gemini-2.5-flash", "groq-gpt-oss-120b"]
    assert labels(body, "llm") == ["Gemini 2.5 Flash", "openai/gpt-oss-120b"]
    assert ids(body, "stt") == ["cartesia-ink-2", "cartesia-ink-whisper", "sarvam-saaras-v3", "elevenlabs-scribe"]
    assert ids(body, "tts") == ["deepgram-aura", "elevenlabs", "elevenlabs-v3"]


def test_another_company_never_sees_them(env):
    client, h, _, _ = env
    body = client.get(URL, headers=h["boss"]).json()
    assert ids(body, "llm") == ["claude-sonnet-5"]
    assert ids(body, "stt") == ["sarvam-saaras-v3"]
    assert ids(body, "tts") == []


def test_a_provider_with_one_model_shows_its_name_and_with_several_shows_each_model(env):
    client, h, _, _ = env
    body = client.get(URL, headers=h["admin"]).json()
    assert labels(body, "stt") == ["Cartesia, ink-2", "Cartesia, ink-whisper", "Sarvam", "ElevenLabs"]
    assert labels(body, "tts") == ["Deepgram", "ElevenLabs, eleven_flash_v2_5", "ElevenLabs, eleven_v3_conversational"]


def test_a_provider_switched_off_for_the_company_hides_its_models(env):
    client, h, _, _ = env
    assert "claude-sonnet-5" not in ids(client.get(URL, headers=h["admin"]).json(), "llm")  # A has the allocation but its provider is off


def test_an_inactive_or_deprecated_model_is_hidden(env):
    client, h, _, _ = env
    body = client.get(URL, headers=h["admin"]).json()
    assert "openai-whisper-1" not in ids(body, "stt")  # inactive in the Super Admin
    assert "claude-haiku-4-5" not in ids(body, "llm")  # deprecated


def test_a_withdrawn_allocation_or_expired_period_hides_the_model(env):
    client, h, maker, _ = env
    with maker() as s:
        s.execute(update(sr.sa_tenant_llm_allocations).where(sr.sa_tenant_llm_allocations.c.tenant_id == A).values(period_end=NOW - timedelta(days=1)))
        s.commit()
    assert ids(client.get(URL, headers=h["admin"]).json(), "llm") == []
    with maker() as s:
        s.execute(update(sr.sa_tenant_llm_allocations).where(sr.sa_tenant_llm_allocations.c.tenant_id == A).values(period_end=NOW + timedelta(days=30), is_enabled=False))
        s.commit()
    assert ids(client.get(URL, headers=h["admin"]).json(), "llm") == []


def test_the_gpt_oss_models_map_to_groq():
    assert ai_id_map.map_llm("openai/gpt-oss-120b") == "groq-gpt-oss-120b"
    assert ai_id_map.map_llm("openai/gpt-oss-20b") == "groq-gpt-oss-20b"


def test_a_model_with_no_mapping_is_skipped_and_logged(env, caplog):
    client, h, _, _ = env
    with caplog.at_level(logging.WARNING, logger="ai_id_map"):
        body = client.get(URL, headers=h["admin"]).json()
    assert "gemini-9-future" not in labels(body, "llm")
    assert any("gemini-9-future" in r.getMessage() for r in caplog.records)


def test_every_mapped_id_is_a_real_registry_id():
    from app.providers.llm.registry import CATALOG as LLM
    from app.providers.stt.registry import CATALOG as STT
    from app.providers.tts.registry import CATALOG as TTS

    assert set(ai_id_map._LLM_BY_CODE.values()) <= set(LLM)
    assert set(ai_id_map._STT_BY_MODEL.values()) | set(ai_id_map._STT_NO_MODEL.values()) <= set(STT)
    assert set(ai_id_map._TTS_BY_MODEL.values()) <= set(TTS)


def test_nothing_secret_is_returned(env):
    client, h, _, _ = env
    text_body = client.get(URL, headers=h["admin"]).text.lower()
    for word in ("key", "credential", "nonce", "token", "balance"):
        assert word not in text_body


# ---------------------------------------------------------------- limits


def test_limits_come_from_the_agent_config_and_are_empty_without_a_row(env):
    client, h, _, _ = env
    assert client.get(URL, headers=h["admin"]).json()["limits"] == {"maxAgents": 5, "maxVersionsPerAgent": 3, "agentsUsed": 3}
    assert client.get(URL, headers=h["boss"]).json()["limits"] == {"maxAgents": None, "maxVersionsPerAgent": None, "agentsUsed": 0}


# ---------------------------------------------------------------- saving the choice


def test_a_choice_is_saved_and_survives_a_new_request(env):
    client, h, maker, _ = env
    r = client.put(URL, json={"kind": "stt", "primary": "cartesia-ink-2", "fallback": "sarvam-saaras-v3"}, headers=h["admin"])
    assert r.status_code == 200
    body = client.get(URL, headers=h["admin"]).json()
    assert (body["stt"]["primary"], body["stt"]["fallback"]) == ("cartesia-ink-2", "sarvam-saaras-v3")
    assert body["stt"]["primaryUnavailable"] is False
    assert body["llm"]["primary"] is None
    with maker() as s:
        row = s.scalar(select(TenantAiDefault).where(TenantAiDefault.kind == "stt"))
        assert row.tenant_id == A and row.updated_by_user_id is not None
    # the other company is untouched
    assert client.get(URL, headers=h["boss"]).json()["stt"]["primary"] is None


def test_saving_again_replaces_the_choice_and_keeps_one_row(env):
    client, h, maker, _ = env
    client.put(URL, json={"kind": "llm", "primary": "gemini-2.5-flash"}, headers=h["admin"])
    client.put(URL, json={"kind": "llm", "primary": "groq-gpt-oss-120b", "fallback": "gemini-2.5-flash"}, headers=h["admin"])
    with maker() as s:
        rows = s.scalars(select(TenantAiDefault).where(TenantAiDefault.kind == "llm")).all()
        assert len(rows) == 1 and rows[0].primary_ref == "groq-gpt-oss-120b" and rows[0].fallback_ref == "gemini-2.5-flash"


@pytest.mark.parametrize(
    "body",
    [
        {"kind": "llm", "primary": "claude-sonnet-5"},  # real id, but its provider is off for this company
        {"kind": "llm", "primary": "gemini-2.5-flash", "fallback": "claude-opus-5"},
        {"kind": "stt", "primary": "openai-whisper-1"},  # inactive
        {"kind": "tts", "primary": "not-a-real-id"},
        {"kind": "llm", "primary": "gemini-2.5-flash", "fallback": "gemini-2.5-flash"},  # same as the primary
        {"kind": "other", "primary": "gemini-2.5-flash"},
    ],
)
def test_a_choice_outside_the_allocation_is_refused_and_saves_nothing(env, body):
    client, h, maker, _ = env
    assert client.put(URL, json=body, headers=h["admin"]).status_code == 422
    with maker() as s:
        assert s.scalar(select(TenantAiDefault)) is None


def test_a_company_cannot_choose_another_companys_option(env):
    client, h, _, _ = env
    # claude-sonnet-5 is allocated to Acme (B) and is B's only LLM option; A's admin must be refused.
    assert client.put(URL, json={"kind": "llm", "primary": "claude-sonnet-5"}, headers=h["admin"]).status_code == 422
    assert client.put(URL, json={"kind": "llm", "primary": "claude-sonnet-5"}, headers=h["boss"]).status_code == 200


def test_a_saved_choice_that_is_later_withdrawn_is_flagged_not_changed(env):
    client, h, maker, _ = env
    client.put(URL, json={"kind": "stt", "primary": "cartesia-ink-2"}, headers=h["admin"])
    with maker() as s:
        s.execute(update(sr.sa_tenant_stt_allocations).where(sr.sa_tenant_stt_allocations.c.tenant_id == A).values(is_enabled=False))
        s.commit()
    body = client.get(URL, headers=h["admin"]).json()
    assert body["stt"]["primary"] == "cartesia-ink-2" and body["stt"]["primaryUnavailable"] is True
    assert body["stt"]["options"] == []


# ---------------------------------------------------------------- new agents start with the saved choice


def _save(maker, **kinds):
    with maker() as s:
        for kind, (primary, fallback) in kinds.items():
            s.add(TenantAiDefault(tenant_id=A, kind=kind, primary_ref=primary, fallback_ref=fallback))
        s.commit()


def test_a_new_agent_gets_the_saved_defaults_for_empty_fields(env):
    _, _, maker, _ = env
    _save(maker, llm=("gemini-2.5-flash", "groq-gpt-oss-120b"), stt=("sarvam-saaras-v3", None), tts=("elevenlabs", "deepgram-aura"))
    data = {"llm_primary": None, "llm_fallback": None, "stt_primary": None, "stt_fallback": None, "tts_primary_voice": None, "tts_fallback_voice": None}
    with maker() as s:
        ai_preferences.fill_agent_defaults(s, A, data)
    assert data == {
        "llm_primary": "gemini-2.5-flash", "llm_fallback": "groq-gpt-oss-120b",
        "stt_primary": "sarvam-saaras-v3", "stt_fallback": None,
        "tts_primary_voice": "elevenlabs", "tts_fallback_voice": "deepgram-aura",
    }


def test_a_value_the_caller_sent_always_wins(env):
    _, _, maker, _ = env
    _save(maker, llm=("gemini-2.5-flash", "groq-gpt-oss-120b"))
    data = {"llm_primary": "groq-gpt-oss-120b", "llm_fallback": None}
    with maker() as s:
        ai_preferences.fill_agent_defaults(s, A, data)
    assert data["llm_primary"] == "groq-gpt-oss-120b"  # kept
    assert data["llm_fallback"] is None  # the saved fallback equals the caller's primary, so it is skipped


def test_a_default_that_is_no_longer_allocated_is_never_applied(env):
    _, _, maker, _ = env
    _save(maker, llm=("claude-sonnet-5", None), stt=("cartesia-ink-2", None))  # claude's provider is off for A
    data = {"llm_primary": None, "stt_primary": "sarvam-saaras-v3"}
    with maker() as s:
        ai_preferences.fill_agent_defaults(s, A, data)
    assert data["llm_primary"] is None and data["stt_primary"] == "sarvam-saaras-v3"


def test_another_companys_default_is_not_applied(env):
    _, _, maker, _ = env
    with maker() as s:
        s.add(TenantAiDefault(tenant_id=B, kind="llm", primary_ref="claude-sonnet-5"))
        s.commit()
    data = {"llm_primary": None}
    with maker() as s:
        ai_preferences.fill_agent_defaults(s, A, data)
    assert data["llm_primary"] is None


def test_create_agent_fills_defaults_before_the_engine_is_chosen(monkeypatch):
    """The route must call fill_agent_defaults on the new agent's data, before the realtime engine is derived from stt_primary."""
    order = []
    monkeypatch.setattr(agents_router.ai_preferences, "fill_agent_defaults", lambda db, tenant_id, data: (order.append("fill"), data.update(llm_primary="gemini-2.5-flash")))
    monkeypatch.setattr(agents_router, "_auto_select_realtime_engine", lambda a, b: (order.append("engine"), "livekit")[1])
    monkeypatch.setattr(agents_router, "_check_references", lambda db, ctx, data: None)
    monkeypatch.setattr(agents_router, "stamp_new", lambda ctx, record: record)
    monkeypatch.setattr(agents_router, "_to_agent_out", lambda db, agent: agent)
    built = {}
    monkeypatch.setattr(agents_router, "Agent", lambda **kw: built.update(kw) or SimpleNamespace(**kw))
    payload = agents_router.AgentCreate(name="Test agent")
    agents_router.create_agent(payload, db=MagicMock(), ctx=SimpleNamespace(tenant_id=A))
    assert order == ["fill", "engine"]
    assert built["llm_primary"] == "gemini-2.5-flash"
