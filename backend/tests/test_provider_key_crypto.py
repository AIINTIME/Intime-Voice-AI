"""Opening a provider key the Super Admin stored: AES-256-GCM, key = base64 of 32 bytes, nonce from the row, associated data = the provider row id.

Every test uses a key made here. No real key, and nothing from the database."""

import base64
import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@localhost:5432/test")

import pytest  # noqa: E402
from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: E402

from app.config import settings  # noqa: E402
from app.services import provider_key_crypto as crypto  # noqa: E402

PROVIDER = uuid.uuid4()
SECRET = b"sk-test-secret-value-1234"


def seal(plaintext: bytes, provider_id=PROVIDER, key: bytes | None = None, nonce: bytes | None = None):
    key = key or MASTER
    nonce = nonce or os.urandom(12)
    return AESGCM(key).encrypt(nonce, plaintext, str(provider_id).encode()), nonce


MASTER = os.urandom(32)
TELEPHONY_MASTER = os.urandom(32)


@pytest.fixture(autouse=True)
def _master(monkeypatch):
    monkeypatch.setattr(settings, "llm_key_encryption_key", base64.b64encode(MASTER).decode())
    monkeypatch.setattr(settings, "telephony_encryption_key", base64.b64encode(TELEPHONY_MASTER).decode())


def test_a_stored_key_opens():
    ct, nonce = seal(SECRET)
    assert crypto.decrypt_provider_secret(ct, nonce, PROVIDER) == SECRET


def test_the_provider_id_may_be_text_or_a_uuid():
    ct, nonce = seal(SECRET)
    assert crypto.decrypt_provider_secret(ct, nonce, str(PROVIDER)) == SECRET


def test_memoryview_bytes_from_the_database_driver_open():
    ct, nonce = seal(SECRET)
    assert crypto.decrypt_provider_secret(memoryview(ct), memoryview(nonce), PROVIDER) == SECRET


def test_urlsafe_base64_for_the_master_key_also_works(monkeypatch):
    monkeypatch.setattr(settings, "llm_key_encryption_key", base64.urlsafe_b64encode(MASTER).decode().rstrip("="))
    ct, nonce = seal(SECRET)
    assert crypto.decrypt_provider_secret(ct, nonce, PROVIDER) == SECRET


def test_another_providers_row_does_not_open():
    """A ciphertext copied onto another provider's row must not open: the associated data is the row id."""
    ct, nonce = seal(SECRET)
    with pytest.raises(crypto.KeyUnreadable):
        crypto.decrypt_provider_secret(ct, nonce, uuid.uuid4())


def test_a_wrong_master_key_does_not_open(monkeypatch):
    ct, nonce = seal(SECRET)
    monkeypatch.setattr(settings, "llm_key_encryption_key", base64.b64encode(os.urandom(32)).decode())
    with pytest.raises(crypto.KeyUnreadable):
        crypto.decrypt_provider_secret(ct, nonce, PROVIDER)


def test_a_damaged_value_does_not_open():
    ct, nonce = seal(SECRET)
    with pytest.raises(crypto.KeyUnreadable):
        crypto.decrypt_provider_secret(bytes([ct[0] ^ 1]) + ct[1:], nonce, PROVIDER)


def test_a_wrong_size_nonce_does_not_open():
    ct, _ = seal(SECRET)
    with pytest.raises(crypto.KeyUnreadable):
        crypto.decrypt_provider_secret(ct, b"short", PROVIDER)


@pytest.mark.parametrize("value", [None, "", "   ", "not base64 at all!!", base64.b64encode(b"too short").decode()])
def test_a_missing_or_malformed_master_key_is_a_configuration_error(monkeypatch, value):
    monkeypatch.setattr(settings, "llm_key_encryption_key", value)
    ct, nonce = seal(SECRET)
    with pytest.raises(crypto.EncryptionKeyMissing):
        crypto.decrypt_provider_secret(ct, nonce, PROVIDER)


def test_errors_never_carry_the_key_or_the_plaintext():
    ct, nonce = seal(SECRET)
    with pytest.raises(crypto.KeyUnreadable) as err:
        crypto.decrypt_provider_secret(ct, nonce, uuid.uuid4())
    text = repr(err.value) + str(err.value)
    assert SECRET.decode() not in text and base64.b64encode(MASTER).decode() not in text


def test_telephony_secrets_open_with_the_telephony_key():
    ct, nonce = seal(SECRET, key=TELEPHONY_MASTER)
    assert crypto.decrypt_telephony_secret(ct, nonce, PROVIDER) == SECRET


def test_the_telephony_key_is_not_the_llm_key():
    """A row sealed under the LLM master key must not open with the telephony key, and vice versa: the two are independent."""
    ct, nonce = seal(SECRET, key=MASTER)
    with pytest.raises(crypto.KeyUnreadable):
        crypto.decrypt_telephony_secret(ct, nonce, PROVIDER)

    ct, nonce = seal(SECRET, key=TELEPHONY_MASTER)
    with pytest.raises(crypto.KeyUnreadable):
        crypto.decrypt_provider_secret(ct, nonce, PROVIDER)


@pytest.mark.parametrize("value", [None, "", "   ", "not base64 at all!!", base64.b64encode(b"too short").decode()])
def test_a_missing_or_malformed_telephony_key_is_a_configuration_error(monkeypatch, value):
    monkeypatch.setattr(settings, "telephony_encryption_key", value)
    ct, nonce = seal(SECRET, key=TELEPHONY_MASTER)
    with pytest.raises(crypto.EncryptionKeyMissing):
        crypto.decrypt_telephony_secret(ct, nonce, PROVIDER)
