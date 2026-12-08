"""The STT or TTS model an agent saved -> the vendor's model name and API key (app/services/speech_resolver.py), the REST clients built from
it (app/services/speech_text.py), and the proof that nothing in the speech path reads the server's own provider keys.

  * what an agent saves is the version code (for example `deepgram-nova-3`); it resolves only if the model is allocated to THIS company
  * the key is opened with the Super Admin's encryption key, in memory, and never appears in a repr, a message or a log line
  * each way it cannot be used gives a clear error the existing "not usable, try the fallback" code already catches
  * there is no fallback to the server's own provider keys

Runs on in-memory SQLite with the registry's table names (plus the credential columns this application's Table objects do not list)."""

import base64
import json
import logging
import os
import uuid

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
from app.services import speech_resolver as sr  # noqa: E402
from app.services import speech_text  # noqa: E402

TENANT = uuid.uuid4()
OTHER_TENANT = uuid.uuid4()
MASTER = os.urandom(32)
SECRET = "sk-speech-test-this-must-never-be-printed"


@pytest.fixture(autouse=True)
def _master(monkeypatch):
    monkeypatch.setattr(settings, "llm_key_encryption_key", base64.b64encode(MASTER).decode())


@pytest.fixture()
def engine():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    opts._md.create_all(eng)
    with eng.begin() as conn:
        for kind in ("stt", "tts"):
            conn.execute(text(f"ALTER TABLE sa_{kind}_providers ADD COLUMN encrypted_credentials BLOB"))
            conn.execute(text(f"ALTER TABLE sa_{kind}_providers ADD COLUMN encryption_nonce BLOB"))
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


def _model(session, kind="stt", *, name="Deepgram", model="nova-3", model_name=None, version="deepgram-nova-3", tenant=TENANT,
           credentials=None, master=MASTER, aad_provider=None, provider_on=True, model_on=True, deprecated=False, alloc=True,
           p_sort=0, m_sort=0):
    """One model with its provider (the credentials sealed the way the Super Admin does) and the allocation of `tenant`."""
    t = opts.SPEECH[kind]
    pid = _add(session, t["providers"], display_name=name, is_active=provider_on, sort_order=p_sort)
    plaintext = json.dumps({"api_key": SECRET}) if credentials is None else credentials
    if plaintext != "none":
        nonce = os.urandom(12)
        ct = AESGCM(master).encrypt(nonce, plaintext.encode(), str(aad_provider or pid).encode())
        session.execute(
            text(f"UPDATE sa_{kind}_providers SET encrypted_credentials = :c, encryption_nonce = :n WHERE id = :i"),
            {"c": ct, "n": nonce, "i": pid.hex},
        )
    vid = _add(session, t["versions"], provider_id=pid, version_code=version)
    mid = _add(session, t["models"], provider_id=pid, model_code=model, display_name=model_name or model, version_id=vid,
               is_active=model_on, is_deprecated=deprecated, sort_order=m_sort)
    if alloc is not None:
        _add(session, t["allocations"], tenant_id=tenant, model_id=mid, is_enabled=alloc)
    session.commit()
    return version


# ---------------------------------------------------------------- the good path
@pytest.mark.parametrize("kind,version,model", [("stt", "deepgram-nova-3", "nova-3"), ("tts", "elevenlabs-v4", "eleven_v4_turbo")])
def test_a_model_allocated_to_the_company_resolves_with_its_name_and_key(db, kind, version, model):
    _model(db, kind, version=version, model=model)
    got = sr.resolve_speech(db, TENANT, kind, version)
    assert (got.kind, got.version_code, got.model_code, got.api_key) == (kind, version, model, SECRET)


def test_resolve_stt_and_resolve_tts_are_the_two_kinds(db):
    _model(db, "stt")
    _model(db, "tts", name="Cartesia", model="sonic-3.6", version="cartesia-sonic")
    assert sr.resolve_stt(db, TENANT, "deepgram-nova-3").kind == "stt"
    assert sr.resolve_tts(db, TENANT, "cartesia-sonic").model_code == "sonic-3.6"
    with pytest.raises(sr.SpeechNotAllocated):  # a TTS version is not an STT model
        sr.resolve_stt(db, TENANT, "cartesia-sonic")


def test_each_saved_version_gets_its_own_model_and_key(db):
    _model(db, "stt", credentials=json.dumps({"api_key": "key-one"}))
    _model(db, "stt", name="Sarvam", model="saaras:v3", version="sarvam-saaras-v3", credentials=json.dumps({"api_key": "key-two"}))
    a, b = sr.resolve_stt(db, TENANT, "deepgram-nova-3"), sr.resolve_stt(db, TENANT, "sarvam-saaras-v3")
    assert (a.model_code, a.api_key) == ("nova-3", "key-one")
    assert (b.model_code, b.api_key) == ("saaras:v3", "key-two")


@pytest.mark.parametrize("model_code,model_name", [("no model provided", None), ("whatever", "No model provided"), ("", "x")])
def test_a_row_marked_no_model_provided_has_no_model_name(db, model_code, model_name):
    _model(db, "stt", name="Inworld", model=model_code, model_name=model_name, version="inworld-stt-1")
    assert sr.resolve_stt(db, TENANT, "inworld-stt-1").model_code is None


def test_a_bare_key_with_no_json_is_accepted_and_trimmed(db):
    _model(db, credentials=f"  {SECRET}\n")
    assert sr.resolve_stt(db, TENANT, "deepgram-nova-3").api_key == SECRET


# ---------------------------------------------------------------- not usable
def test_nothing_selected_says_so(db):
    for empty in (None, ""):
        with pytest.raises(sr.SpeechNotSelected, match="No speech-to-text model is selected"):
            sr.resolve_stt(db, TENANT, empty)
        with pytest.raises(sr.SpeechNotSelected, match="No text-to-speech model is selected"):
            sr.resolve_tts(db, TENANT, empty)


@pytest.mark.parametrize("old_name", ["not-allocated-at-all", "nova-3", "deepgram", str(uuid.uuid4())])
def test_a_value_that_is_not_an_allocated_version_code_is_refused_never_guessed(db, old_name):
    _model(db)
    with pytest.raises(sr.SpeechNotAllocated, match="not allocated to your organization"):
        sr.resolve_stt(db, TENANT, old_name)


def test_another_companys_model_never_resolves_even_with_the_right_code(db):
    _model(db, tenant=OTHER_TENANT)
    with pytest.raises(sr.SpeechNotAllocated):
        sr.resolve_stt(db, TENANT, "deepgram-nova-3")
    assert sr.resolve_stt(db, OTHER_TENANT, "deepgram-nova-3").model_code == "nova-3"


@pytest.mark.parametrize("kind", ["stt", "tts"])
@pytest.mark.parametrize("off", [{"alloc": False}, {"alloc": None}, {"provider_on": False}, {"model_on": False}, {"deprecated": True}])
def test_every_way_to_switch_a_model_off_stops_the_call(db, kind, off):
    _model(db, kind, **off)
    with pytest.raises(sr.SpeechNotAllocated):
        sr.resolve_speech(db, TENANT, kind, "deepgram-nova-3")


def test_when_the_same_version_has_two_models_the_first_in_the_super_admin_order_wins(db):
    _model(db, name="A", model="second", p_sort=2)
    _model(db, name="B", model="first", p_sort=1)
    assert sr.resolve_stt(db, TENANT, "deepgram-nova-3").model_code == "first"


def test_a_version_this_application_has_no_code_for_says_so(db):
    _model(db, version="vendor-we-have-no-code-for")
    with pytest.raises(sr.SpeechUnsupportedProvider, match="vendor-we-have-no-code-for"):
        sr.resolve_stt(db, TENANT, "vendor-we-have-no-code-for")


def test_a_provider_with_no_stored_key_says_so(db):
    _model(db, credentials="none")
    with pytest.raises(sr.SpeechNoKey, match="No API key is set"):
        sr.resolve_stt(db, TENANT, "deepgram-nova-3")


@pytest.mark.parametrize("stored", [json.dumps({"api_key": "  "}), json.dumps({}), json.dumps({"api_key": 5}), json.dumps([1]), "   "])
def test_an_empty_or_odd_stored_key_says_so(db, stored):
    _model(db, credentials=stored)
    with pytest.raises(sr.SpeechNoKey):
        sr.resolve_stt(db, TENANT, "deepgram-nova-3")


def test_credentials_sealed_with_another_encryption_key_are_unreadable(db):
    _model(db, master=os.urandom(32))
    with pytest.raises(sr.SpeechKeyUnreadable, match="could not be read"):
        sr.resolve_stt(db, TENANT, "deepgram-nova-3")


def test_credentials_copied_from_another_provider_row_are_unreadable(db):
    _model(db, aad_provider=uuid.uuid4())
    with pytest.raises(sr.SpeechKeyUnreadable):
        sr.resolve_stt(db, TENANT, "deepgram-nova-3")


@pytest.mark.parametrize("value", [None, "", "garbage"])
def test_no_encryption_key_on_this_server_is_unreadable_never_a_silent_fallback(db, monkeypatch, value):
    _model(db)
    monkeypatch.setattr(settings, "llm_key_encryption_key", value)
    monkeypatch.setattr(settings, "deepgram_api_key", "server-own-key-must-not-be-used")
    with pytest.raises(sr.SpeechKeyUnreadable, match="cannot open the stored provider keys"):
        sr.resolve_stt(db, TENANT, "deepgram-nova-3")


def test_every_failure_is_a_provider_not_configured_so_the_fallback_logic_still_catches_it(db):
    for err in (sr.SpeechNotSelected, sr.SpeechNotAllocated, sr.SpeechUnsupportedProvider, sr.SpeechNoKey, sr.SpeechKeyUnreadable):
        assert issubclass(err, sr.SpeechResolveError) and issubclass(err, ProviderNotConfigured)
    with pytest.raises(ProviderNotConfigured):
        sr.resolve_tts(db, TENANT, None)


def test_an_unknown_kind_is_a_programming_error(db):
    with pytest.raises(ValueError):
        sr.resolve_speech(db, TENANT, "llm", "x")


# ---------------------------------------------------------------- the key stays out of every text
def test_the_key_is_in_no_repr_message_or_log_line(db, caplog):
    caplog.set_level(logging.DEBUG)
    _model(db)
    _model(db, name="Other", version="sarvam-saaras-v3", model="saaras:v3", master=os.urandom(32))
    got = sr.resolve_stt(db, TENANT, "deepgram-nova-3")
    assert SECRET not in repr(got) and SECRET not in str(got) and "<hidden>" in repr(got)
    with pytest.raises(sr.SpeechKeyUnreadable) as err:
        sr.resolve_stt(db, TENANT, "sarvam-saaras-v3")
    for text_ in (repr(err.value), str(err.value), caplog.text):
        assert SECRET not in text_ and base64.b64encode(MASTER).decode() not in text_


def test_the_resolved_model_is_frozen(db):
    _model(db)
    got = sr.resolve_stt(db, TENANT, "deepgram-nova-3")
    with pytest.raises(Exception):
        got.api_key = "other"  # type: ignore[misc]


def test_the_credential_columns_are_selected_only_in_the_resolver():
    import inspect

    assert "encrypted_credentials" in inspect.getsource(sr)
    for table in opts.SPEECH["stt"].values():
        assert "encrypted_credentials" not in table.c and "encryption_nonce" not in table.c


# ---------------------------------------------------------------- the session-less form
def test_resolve_for_tenant_uses_its_own_short_session(engine, monkeypatch):
    seed = sessionmaker(bind=engine)()
    _model(seed)
    seed.close()
    import app.database as database

    monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=engine))
    got = sr.resolve_speech_for_tenant(TENANT, "stt", "deepgram-nova-3")
    assert got.model_code == "nova-3" and got.api_key == SECRET


# ---------------------------------------------------------------- the REST clients
def test_get_tts_provider_resolves_for_the_tenant_then_builds_with_the_stored_key_and_model(db, monkeypatch):
    _model(db, "tts", name="ElevenLabs", model="the-registry-v4", version="elevenlabs-v4")
    monkeypatch.setattr(settings, "elevenlabs_api_key", "server-own-key-must-not-be-used")
    provider = speech_text.get_tts_provider(db, TENANT, "elevenlabs-v4")
    assert provider._model_id == "the-registry-v4" and provider._api_key == SECRET


def test_get_stt_provider_builds_with_the_stored_key_and_model(db, monkeypatch):
    _model(db, "stt")
    monkeypatch.setattr(settings, "deepgram_api_key", "server-own-key-must-not-be-used")
    provider = speech_text.get_stt_provider(db, TENANT, "deepgram-nova-3")
    assert provider._api_key == SECRET and provider._model == "nova-3"


def test_the_rest_clients_refuse_another_companys_model_and_a_missing_key(db):
    _model(db, "stt", tenant=OTHER_TENANT)
    with pytest.raises(ProviderNotConfigured):
        speech_text.get_stt_provider(db, TENANT, "deepgram-nova-3")
    _model(db, "tts", name="Cartesia", model="sonic-3.6", version="cartesia-sonic", credentials="none")
    with pytest.raises(ProviderNotConfigured):
        speech_text.get_tts_provider(db, TENANT, "cartesia-sonic")


def test_google_is_not_built_it_is_not_in_the_registry_and_has_no_stored_key_form():
    for builder, kind, version in ((speech_text.build_stt_provider, "stt", "google-stt"), (speech_text.build_tts_provider, "tts", "google-tts")):
        with pytest.raises(sr.SpeechUnsupportedProvider):
            builder(sr.ResolvedSpeech(kind, version, None, "k"))


# ---------------------------------------------------------------- no .env keys anywhere in the speech path
SERVER_KEY_SETTINGS = (
    "openai_api_key", "sarvam_api_key", "inworld_api_key", "deepgram_api_key", "cartesia_api_key", "elevenlabs_api_key",
    "soniox_api_key", "smallest_api_key", "fish_api_key", "google_stt_api_key",
)


def test_no_speech_code_reads_the_servers_own_provider_keys():
    """A guard against it coming back: the speech modules never mention the .env key settings."""
    import inspect

    from app.livekit import provider_mapping

    leaf_sources = "".join(inspect.getsource(f) for f in (provider_mapping._build_stt_leaf, provider_mapping._build_tts_leaf, provider_mapping.build_stt, provider_mapping.build_tts))
    for source in (inspect.getsource(sr), inspect.getsource(speech_text), leaf_sources):
        for name in SERVER_KEY_SETTINGS:
            assert name not in source, name


def test_the_old_registries_no_longer_build_clients():
    from app.providers.stt import registry as stt_registry
    from app.providers.tts import registry as tts_registry

    for module, getter in ((stt_registry, "get_stt_provider"), (tts_registry, "get_tts_provider")):
        assert not hasattr(module, getter) and not hasattr(module, "_instances")
