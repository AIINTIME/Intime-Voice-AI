"""The LLM model an agent saved -> the vendor's model name, endpoint and API key (app/services/llm_resolver.py).

  * only a model allocated to THIS company resolves (the same rule as the Voice & Models picker)
  * the key is opened with the Super Admin's encryption key, in memory, and never appears in a repr, a message or a log line
  * each way it cannot be used gives a clear error that the existing "provider not usable, try the fallback" code already catches
  * there is no fallback to the server's own provider keys

Runs on in-memory SQLite with the registry's table names (plus the key and URL columns this application's Table objects do not list)."""

import base64
import logging
import os
import uuid
from datetime import datetime, timedelta, timezone

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
import sqlalchemy as sa  # noqa: E402
from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.config import settings  # noqa: E402
from app.providers.errors import ProviderNotConfigured  # noqa: E402
from app.services import agent_model_options as opts  # noqa: E402
from app.services import llm_resolver as lr  # noqa: E402

NOW = datetime(2026, 12, 7, 12, 0, 0, tzinfo=timezone.utc)
TENANT = uuid.uuid4()
OTHER_TENANT = uuid.uuid4()
MASTER = os.urandom(32)
SECRET = "sk-test-this-must-never-be-printed"


@pytest.fixture(autouse=True)
def _master(monkeypatch):
    monkeypatch.setattr(settings, "llm_key_encryption_key", base64.b64encode(MASTER).decode())


@pytest.fixture()
def engine():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    opts._md.create_all(eng)
    with eng.begin() as conn:
        conn.execute(text("ALTER TABLE sa_llm_providers ADD COLUMN encrypted_api_key BLOB"))
        conn.execute(text("ALTER TABLE sa_llm_providers ADD COLUMN encryption_nonce BLOB"))
        conn.execute(text("ALTER TABLE sa_llm_models ADD COLUMN api_base_url TEXT"))
    return eng


@pytest.fixture()
def db(engine):
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def _add(session, table, **values):
    values.setdefault("id", uuid.uuid4())
    session.execute(sa.insert(table).values(**values))
    return values["id"]


def _model(session, *, code="openai", name="OpenAI", model="gpt-4o", url="https://api.openai.com/v1", tenant=TENANT, key=SECRET,
           master=MASTER, aad_provider=None, provider_on=True, model_on=True, deprecated=False, alloc=True, provider_alloc=True,
           start=None, end=None):
    """One model with its provider (the key sealed the way the Super Admin does) and the allocations of `tenant`."""
    pid = _add(session, opts.LLM_PROVIDERS, provider_code=code, display_name=name, is_active=provider_on, sort_order=0)
    if key is not None:
        nonce = os.urandom(12)
        ct = AESGCM(master).encrypt(nonce, key.encode(), str(aad_provider or pid).encode())
        session.execute(text("UPDATE sa_llm_providers SET encrypted_api_key = :c, encryption_nonce = :n WHERE id = :i"), {"c": ct, "n": nonce, "i": pid.hex})
    if provider_alloc is not None:
        _add(session, opts.LLM_PROVIDER_ALLOCATIONS, tenant_id=tenant, provider_id=pid, is_enabled=provider_alloc)
    mid = _add(session, opts.LLM_MODELS, provider_id=pid, model_code=model, display_name=model, is_active=model_on, is_deprecated=deprecated, sort_order=0)
    session.execute(text("UPDATE sa_llm_models SET api_base_url = :u WHERE id = :i"), {"u": url, "i": mid.hex})
    if alloc is not None:
        _add(session, opts.LLM_ALLOCATIONS, tenant_id=tenant, model_id=mid, is_enabled=alloc, period_start=start, period_end=end)
    session.commit()
    return str(mid)


# ---------------------------------------------------------------- the good path
def test_a_model_allocated_to_the_company_resolves_with_its_name_url_and_key(db):
    mid = _model(db, code="groq", model="openai/gpt-oss-120b", url="https://api.groq.com/openai/v1")
    got = lr.resolve_llm(db, TENANT, mid, NOW)
    assert (got.provider_code, got.model_code, got.base_url, got.api_key, got.model_id) == (
        "groq", "openai/gpt-oss-120b", "https://api.groq.com/openai/v1", SECRET, mid,
    )


@pytest.mark.parametrize("url", ["https://api.deepseek.com", "https://api.deepseek.com/anthropic"])
def test_a_deepseek_model_resolves_with_its_own_url(db, url):
    mid = _model(db, code="deepseek", name="DeepSeek", model="deepseek-chat", url=url)
    got = lr.resolve_llm(db, TENANT, mid, NOW)
    assert (got.provider_code, got.model_code, got.base_url, got.api_key) == ("deepseek", "deepseek-chat", url, SECRET)


def test_each_saved_id_gets_its_own_model_and_key_when_several_are_allocated(db):
    first = _model(db, code="openai", model="gpt-4o", key="key-one")
    second = _model(db, code="anthropic", name="Anthropic", model="claude-sonnet-5", url="https://api.anthropic.com", key="key-two")
    a, b = lr.resolve_llm(db, TENANT, first, NOW), lr.resolve_llm(db, TENANT, second, NOW)
    assert (a.model_code, a.api_key, a.provider_code) == ("gpt-4o", "key-one", "openai")
    assert (b.model_code, b.api_key, b.provider_code) == ("claude-sonnet-5", "key-two", "anthropic")


@pytest.mark.parametrize("stored,sent", [("openai-gpt-4o-mini", "gpt-4o-mini"), ("openai-gpt-4o", "gpt-4o"), ("gpt-4o-mini", "gpt-4o-mini"), ("gpt-4o", "gpt-4o")])
def test_an_openai_code_with_the_applications_prefix_is_sent_as_the_vendors_name(db, caplog, stored, sent):
    """OpenAI answers `openai-gpt-4o-mini` with 404 model_not_found. The prefix is dropped (and logged); a correct code is untouched."""
    mid = _model(db, code="openai", model=stored)
    with caplog.at_level(logging.WARNING, logger="llm_resolver"):
        got = lr.resolve_llm(db, TENANT, mid, NOW)
    assert got.model_code == sent
    assert (stored != sent) == any("LLM_MODEL_CODE_FIXED" in r.getMessage() for r in caplog.records)


@pytest.mark.parametrize(
    "code,model",
    [("groq", "openai/gpt-oss-120b"), ("openrouter", "openai/gpt-4o"), ("anthropic", "claude-haiku-4-5"), ("google", "gemini-2.5-flash")],
)
def test_other_vendors_codes_are_never_touched(db, code, model):
    mid = _model(db, code=code, model=model, url="https://example.test/v1")
    assert lr.resolve_llm(db, TENANT, mid, NOW).model_code == model


def test_a_model_with_no_stored_url_has_none(db):
    mid = _model(db, url=None)
    assert lr.resolve_llm(db, TENANT, mid, NOW).base_url is None


def test_the_key_has_its_edges_trimmed(db):
    mid = _model(db, key=f"  {SECRET}\n")
    assert lr.resolve_llm(db, TENANT, mid, NOW).api_key == SECRET


def test_a_period_that_covers_now_or_has_no_limit_resolves(db):
    assert lr.resolve_llm(db, TENANT, _model(db), NOW)
    assert lr.resolve_llm(db, TENANT, _model(db, code="anthropic", start=NOW - timedelta(days=1), end=NOW + timedelta(days=1)), NOW)


# ---------------------------------------------------------------- not usable
def test_nothing_selected_says_so(db):
    for empty in (None, ""):
        with pytest.raises(lr.LLMNotSelected, match="No LLM model is selected"):
            lr.resolve_llm(db, TENANT, empty, NOW)


@pytest.mark.parametrize("old_name", ["openai-gpt-4o", "claude-sonnet-5", "groq-gpt-oss-120b", "not-a-uuid"])
def test_an_old_hardcoded_name_is_refused_never_guessed(db, old_name):
    _model(db)
    with pytest.raises(lr.LLMNotAllocated, match="no longer available"):
        lr.resolve_llm(db, TENANT, old_name, NOW)


def test_an_id_that_exists_nowhere_is_not_allocated(db):
    with pytest.raises(lr.LLMNotAllocated, match="not allocated to your organization"):
        lr.resolve_llm(db, TENANT, str(uuid.uuid4()), NOW)


def test_another_companys_model_never_resolves_even_with_a_valid_id(db):
    mid = _model(db, tenant=OTHER_TENANT)
    with pytest.raises(lr.LLMNotAllocated):
        lr.resolve_llm(db, TENANT, mid, NOW)
    assert lr.resolve_llm(db, OTHER_TENANT, mid, NOW).model_code == "gpt-4o"


@pytest.mark.parametrize(
    "off",
    [
        {"alloc": False},
        {"alloc": None},
        {"provider_alloc": False},
        {"provider_alloc": None},
        {"provider_on": False},
        {"model_on": False},
        {"deprecated": True},
        {"end": NOW - timedelta(seconds=1)},
        {"start": NOW + timedelta(days=1)},
    ],
)
def test_every_way_to_switch_a_model_off_stops_the_call(db, off):
    mid = _model(db, **off)
    with pytest.raises(lr.LLMNotAllocated):
        lr.resolve_llm(db, TENANT, mid, NOW)


def test_a_vendor_this_application_cannot_call_yet_says_so(db):
    mid = _model(db, code="mistral")
    with pytest.raises(lr.LLMUnsupportedProvider, match="mistral"):
        lr.resolve_llm(db, TENANT, mid, NOW)


def test_a_provider_with_no_stored_key_says_so(db):
    mid = _model(db, key=None)
    with pytest.raises(lr.LLMNoKey, match="No API key is set"):
        lr.resolve_llm(db, TENANT, mid, NOW)


def test_an_empty_stored_key_says_so(db):
    mid = _model(db, key="   ")
    with pytest.raises(lr.LLMNoKey):
        lr.resolve_llm(db, TENANT, mid, NOW)


def test_a_key_sealed_with_another_encryption_key_is_unreadable(db):
    mid = _model(db, master=os.urandom(32))
    with pytest.raises(lr.LLMKeyUnreadable, match="could not be read"):
        lr.resolve_llm(db, TENANT, mid, NOW)


def test_a_key_copied_from_another_provider_row_is_unreadable(db):
    mid = _model(db, aad_provider=uuid.uuid4())
    with pytest.raises(lr.LLMKeyUnreadable):
        lr.resolve_llm(db, TENANT, mid, NOW)


@pytest.mark.parametrize("value", [None, "", "garbage"])
def test_no_encryption_key_on_this_server_is_unreadable_never_a_silent_fallback(db, monkeypatch, value):
    mid = _model(db)
    monkeypatch.setattr(settings, "llm_key_encryption_key", value)
    monkeypatch.setattr(settings, "openai_api_key", "server-own-key-must-not-be-used")
    with pytest.raises(lr.LLMKeyUnreadable, match="cannot open the stored provider keys"):
        lr.resolve_llm(db, TENANT, mid, NOW)


def test_every_failure_is_a_provider_not_configured_so_the_fallback_logic_still_catches_it(db):
    for err in (lr.LLMNotSelected, lr.LLMNotAllocated, lr.LLMUnsupportedProvider, lr.LLMNoKey, lr.LLMKeyUnreadable):
        assert issubclass(err, lr.LLMResolveError) and issubclass(err, ProviderNotConfigured)
    with pytest.raises(ProviderNotConfigured):
        lr.resolve_llm(db, TENANT, None, NOW)


# ---------------------------------------------------------------- the key stays out of every text
def test_the_key_is_in_no_repr_message_or_log_line(db, caplog):
    caplog.set_level(logging.DEBUG)
    good = _model(db)
    bad_master = _model(db, master=os.urandom(32))
    got = lr.resolve_llm(db, TENANT, good, NOW)
    assert SECRET not in repr(got) and SECRET not in str(got) and "<hidden>" in repr(got)
    with pytest.raises(lr.LLMKeyUnreadable) as err:
        lr.resolve_llm(db, TENANT, bad_master, NOW)
    for text_ in (repr(err.value), str(err.value), caplog.text):
        assert SECRET not in text_ and base64.b64encode(MASTER).decode() not in text_


def test_the_resolved_model_is_frozen(db):
    got = lr.resolve_llm(db, TENANT, _model(db), NOW)
    with pytest.raises(Exception):
        got.api_key = "other"  # type: ignore[misc]


# ---------------------------------------------------------------- the session-less form
def test_resolve_for_tenant_uses_its_own_short_session(engine, monkeypatch):
    seed = sessionmaker(bind=engine)()
    mid = _model(seed)
    seed.close()
    import app.database as database

    monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=engine))
    got = lr.resolve_llm_for_tenant(TENANT, mid)
    assert got.model_code == "gpt-4o" and got.api_key == SECRET
