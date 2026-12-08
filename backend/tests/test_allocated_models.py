"""The Provider then Model pickers: the LLM, STT and TTS models the platform allocated to the signed-in company.

  * only what the Super Admin allocated to THIS company appears (never another company's)
  * every way to switch a model off hides it: company allocation, provider allocation, inactive, deprecated, period over
  * a provider with no stored key is listed but not usable, and says why
  * the key itself is never selected: only whether it exists
  * a database without the registry tables gives empty lists, not an error

Runs on in-memory SQLite with the same table names as the Super Admin's registry (plus the two key columns, which the application's
own Table objects deliberately do not list)."""

import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
import sqlalchemy as sa  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.main import app  # noqa: E402
from app.routers import providers as providers_router  # noqa: E402
from app.services import agent_model_options as opts  # noqa: E402

NOW = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
TENANT = uuid.uuid4()
OTHER_TENANT = uuid.uuid4()
SECRET = b"sk-this-must-never-appear-anywhere"


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    opts._md.create_all(engine)
    with engine.begin() as conn:  # the key columns exist in the real tables; this application's Table objects do not list them
        conn.execute(text("ALTER TABLE sa_llm_providers ADD COLUMN encrypted_api_key BLOB"))
        conn.execute(text("ALTER TABLE sa_stt_providers ADD COLUMN encrypted_credentials BLOB"))
        conn.execute(text("ALTER TABLE sa_tts_providers ADD COLUMN encrypted_credentials BLOB"))
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def _add(session, table, **values):
    values.setdefault("id", uuid.uuid4())
    session.execute(sa.insert(table).values(**values))
    return values["id"]


def _set_key(session, table_name, column, provider_id, value=SECRET):
    session.execute(text(f"UPDATE {table_name} SET {column} = :v WHERE id = :i"), {"v": value, "i": provider_id.hex})


def _llm(session, *, code="openai", name="OpenAI", model="GPT-4o", tenant=TENANT, key=True, provider_on=True, model_on=True, deprecated=False,
         alloc=True, provider_alloc=True, start=None, end=None, p_sort=0, m_sort=0, provider_id=None):
    """One LLM model with its provider and the allocations of `tenant`. Reuses the provider row when provider_id is given."""
    pid = provider_id or _add(session, opts.LLM_PROVIDERS, provider_code=code, display_name=name, is_active=provider_on, sort_order=p_sort)
    if provider_id is None:
        if key:
            _set_key(session, "sa_llm_providers", "encrypted_api_key", pid)
        if provider_alloc is not None:
            _add(session, opts.LLM_PROVIDER_ALLOCATIONS, tenant_id=tenant, provider_id=pid, is_enabled=provider_alloc)
    mid = _add(session, opts.LLM_MODELS, provider_id=pid, model_code=model.lower(), display_name=model, is_active=model_on,
               is_deprecated=deprecated, sort_order=m_sort)
    if alloc is not None:
        _add(session, opts.LLM_ALLOCATIONS, tenant_id=tenant, model_id=mid, is_enabled=alloc, period_start=start, period_end=end)
    session.commit()
    return pid, mid


def _speech(session, kind, *, name="Deepgram", model="nova-3", version="deepgram-nova-3", tenant=TENANT, key=True, provider_on=True, model_on=True,
            deprecated=False, alloc=True, p_sort=0, m_sort=0, provider_id=None):
    t = opts.SPEECH[kind]
    pid = provider_id or _add(session, t["providers"], display_name=name, is_active=provider_on, sort_order=p_sort)
    if provider_id is None and key:
        _set_key(session, f"sa_{kind}_providers", "encrypted_credentials", pid, b'{"api_key": "' + SECRET + b'"}')
    vid = _add(session, t["versions"], provider_id=pid, version_code=version)
    mid = _add(session, t["models"], provider_id=pid, model_code=model, display_name=model, version_id=vid, is_active=model_on,
               is_deprecated=deprecated, sort_order=m_sort)
    if alloc is not None:
        _add(session, t["allocations"], tenant_id=tenant, model_id=mid, is_enabled=alloc)
    session.commit()
    return pid, mid


def _llm_ids(db, tenant=TENANT):
    return [m["label"] for p in opts.list_allocated(db, tenant, NOW)["llm"] for m in p["models"]]


# ---------------------------------------------------------------- LLM
def test_only_models_allocated_to_this_company_appear_grouped_by_provider(db):
    pid, m1 = _llm(db, code="openai", name="OpenAI", model="GPT-4o", p_sort=2)
    _llm(db, code="openai", name="OpenAI", model="GPT-4o mini", provider_id=pid, m_sort=1)
    _llm(db, code="anthropic", name="Anthropic", model="Claude Sonnet 5", p_sort=1)
    _llm(db, code="google", name="Google", model="Gemini", provider_alloc=None, alloc=None)  # never allocated to anyone
    result = opts.list_allocated(db, TENANT, NOW)["llm"]
    assert [p["name"] for p in result] == ["Anthropic", "OpenAI"]  # provider sort order
    assert [m["label"] for m in result[1]["models"]] == ["GPT-4o", "GPT-4o mini"]  # model sort order
    assert result[1]["models"][0]["id"] == str(m1)  # an LLM option is the model's id in the registry
    assert result[1]["id"] == str(pid)


def test_another_company_allocation_is_never_shown(db):
    _llm(db, model="Theirs", tenant=OTHER_TENANT)
    _llm(db, code="groq", name="Groq", model="Mine")
    assert _llm_ids(db) == ["Mine"]
    assert _llm_ids(db, OTHER_TENANT) == ["Theirs"]


@pytest.mark.parametrize(
    "off",
    [
        {"alloc": False},  # the company allocation of the model is off
        {"alloc": None},  # no allocation row at all
        {"provider_alloc": False},  # the company allocation of the provider is off
        {"provider_alloc": None},  # no provider allocation row
        {"provider_on": False},  # the platform switched the provider off
        {"model_on": False},  # the platform switched the model off
        {"deprecated": True},
        {"end": NOW - timedelta(seconds=1)},  # the period is over
        {"start": NOW + timedelta(days=1)},  # the period has not started
    ],
)
def test_every_way_to_switch_a_model_off_hides_it(db, off):
    _llm(db, model="Hidden", **off)
    assert _llm_ids(db) == []


def test_a_period_that_covers_now_or_has_no_limit_shows(db):
    _llm(db, model="Open ended")
    _llm(db, code="anthropic", name="Anthropic", model="Inside", start=NOW - timedelta(days=1), end=NOW + timedelta(days=1))
    assert sorted(_llm_ids(db)) == ["Inside", "Open ended"]


def test_a_provider_without_a_stored_key_is_listed_but_not_usable(db):
    _llm(db, model="No key", key=False)
    [model] = opts.list_allocated(db, TENANT, NOW)["llm"][0]["models"]
    assert model["configured"] is False and model["reason"] == "No key set by the Super Admin"


def test_a_provider_this_application_cannot_call_yet_says_so(db):
    _llm(db, code="mistral", name="Mistral", model="Large")
    [model] = opts.list_allocated(db, TENANT, NOW)["llm"][0]["models"]
    assert model["configured"] is False and model["reason"] == "Not supported yet"


def test_deepseek_is_usable_when_it_has_a_key(db):
    _llm(db, code="deepseek", name="DeepSeek", model="deepseek-chat")
    [model] = opts.list_allocated(db, TENANT, NOW)["llm"][0]["models"]
    assert model["configured"] is True and model["reason"] is None


def test_a_usable_model_has_no_reason(db):
    _llm(db, model="GPT-4o")
    [model] = opts.list_allocated(db, TENANT, NOW)["llm"][0]["models"]
    assert model["configured"] is True and model["reason"] is None


def test_two_allocation_rows_for_one_model_show_it_once(db):
    pid, mid = _llm(db, model="GPT-4o")
    _add(db, opts.LLM_ALLOCATIONS, tenant_id=TENANT, model_id=mid, is_enabled=True)
    db.commit()
    assert _llm_ids(db) == ["GPT-4o"]


# ---------------------------------------------------------------- STT and TTS
def test_stt_offers_the_version_code_the_agent_already_saves(db):
    _speech(db, "stt", name="Deepgram", model="nova-3", version="deepgram-nova-3")
    [provider] = opts.list_allocated(db, TENANT, NOW)["stt"]
    assert provider["name"] == "Deepgram"
    assert provider["models"] == [{"id": "deepgram-nova-3", "label": "nova-3", "configured": True, "reason": None}]


def test_tts_offers_the_version_code_too(db):
    _speech(db, "tts", name="ElevenLabs", model="eleven_v4_turbo", version="elevenlabs-v4")
    [provider] = opts.list_allocated(db, TENANT, NOW)["tts"]
    assert provider["models"][0]["id"] == "elevenlabs-v4"


def test_a_model_the_vendor_does_not_name_shows_as_default(db):
    _speech(db, "stt", name="Inworld", model="no model provided", version="inworld-stt-1")
    assert opts.list_allocated(db, TENANT, NOW)["stt"][0]["models"][0]["label"] == "Default"


@pytest.mark.parametrize("kind", ["stt", "tts"])
@pytest.mark.parametrize(
    "off", [{"alloc": False}, {"alloc": None}, {"provider_on": False}, {"model_on": False}, {"deprecated": True}, {"tenant": OTHER_TENANT}]
)
def test_speech_models_are_hidden_the_same_ways(db, kind, off):
    _speech(db, kind, **off)
    assert opts.list_allocated(db, TENANT, NOW)[kind] == []


@pytest.mark.parametrize("kind", ["stt", "tts"])
def test_speech_provider_without_a_key_or_without_code_is_listed_but_not_usable(db, kind):
    _speech(db, kind, name="NoKey", key=False)
    _speech(db, kind, name="Unknown", version="vendor-we-have-no-code-for")
    by_name = {p["name"]: p["models"][0] for p in opts.list_allocated(db, TENANT, NOW)[kind]}
    assert by_name["NoKey"]["reason"] == "No key set by the Super Admin"
    assert by_name["Unknown"]["reason"] == "Not supported yet"


# ---------------------------------------------------------------- the key never leaves the database
def test_the_key_is_never_selected_and_never_returned(db):
    _llm(db, model="GPT-4o")
    _speech(db, "stt")
    _speech(db, "tts", name="Cartesia", model="sonic", version="cartesia-sonic")
    sql: list[str] = []
    event.listen(db.get_bind(), "before_cursor_execute", lambda conn, cur, stmt, params, ctx, many: sql.append(stmt))
    result = opts.list_allocated(db, TENANT, NOW)
    assert SECRET.decode() not in repr(result)
    selects = [s for s in sql if s.lstrip().upper().startswith("SELECT")]
    assert len(selects) == 3
    for statement in selects:
        without_the_null_test = re.sub(r"sa_\w+\.encrypted_\w+ IS NOT NULL", "", statement)
        assert "encrypted_" not in without_the_null_test, statement


def test_no_key_column_is_listed_on_the_table_objects():
    for table in opts._md.tables.values():
        assert not [c.name for c in table.columns if "encrypt" in c.name or "nonce" in c.name or "key" in c.name], table.name


# ---------------------------------------------------------------- a database without the registry
def test_a_database_without_the_registry_tables_gives_empty_lists():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    session = sessionmaker(bind=engine)()
    assert opts.list_allocated(session, TENANT, NOW) == {"llm": [], "stt": [], "tts": []}


# ---------------------------------------------------------------- the route
def test_the_route_serves_only_the_signed_in_company_in_camel_case(db):
    _llm(db, model="Mine")
    _llm(db, code="groq", name="Groq", model="Theirs", tenant=OTHER_TENANT)
    body = providers_router.get_allocated_catalog(db=db, ctx=SimpleNamespace(tenant_id=TENANT))
    dumped = body.model_dump(by_alias=True)
    assert [m["label"] for p in dumped["llm"] for m in p["models"]] == ["Mine"]
    assert set(dumped) == {"llm", "stt", "tts"}
    assert set(dumped["llm"][0]["models"][0]) == {"id", "label", "configured", "reason"}


def test_the_route_needs_a_login():
    assert TestClient(app).get("/api/providers/allocated").status_code in (401, 403)


def test_the_route_sits_behind_the_agent_studio_page_gate():
    route = next(r for r in providers_router.router.routes if r.path == "/api/providers/allocated")
    assert route.methods == {"GET"}
    assert providers_router.router.dependencies  # require_page("agent_studio.agents") on the whole router
