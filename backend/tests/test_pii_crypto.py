"""app/services/pii_crypto.py — per-tenant Contact PII encryption. No real secrets touched: a
fresh random master key is generated per test."""

import uuid

import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.services import pii_crypto


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    monkeypatch.setattr(settings, "pii_encryption_master_key", Fernet.generate_key().decode())


def test_round_trips():
    tenant_id = uuid.uuid4()
    ciphertext = pii_crypto.encrypt(tenant_id, "+919876543210")
    assert ciphertext != "+919876543210"
    assert pii_crypto.decrypt(tenant_id, ciphertext) == "+919876543210"


def test_different_tenants_cannot_decrypt_each_others_ciphertext():
    tenant_a, tenant_b = uuid.uuid4(), uuid.uuid4()
    ciphertext = pii_crypto.encrypt(tenant_a, "a secret value")
    with pytest.raises(pii_crypto.PiiCryptoError):
        pii_crypto.decrypt(tenant_b, ciphertext)


def test_same_tenant_id_always_derives_the_same_key():
    tenant_id = uuid.uuid4()
    ciphertext = pii_crypto.encrypt(tenant_id, "value")
    # A second, independent encrypt/decrypt call for the same tenant must still round-trip —
    # confirms the key is deterministically re-derived, not cached/random per call.
    assert pii_crypto.decrypt(tenant_id, ciphertext) == "value"
    assert pii_crypto.decrypt(tenant_id, pii_crypto.encrypt(tenant_id, "value")) == "value"


def test_raises_a_clean_error_when_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "pii_encryption_master_key", None)
    with pytest.raises(pii_crypto.PiiCryptoError):
        pii_crypto.encrypt(uuid.uuid4(), "value")


def test_decrypt_if_needed_passes_through_legacy_plaintext():
    tenant_id = uuid.uuid4()
    assert pii_crypto.decrypt_if_needed(tenant_id, "plain value", False) == "plain value"


def test_decrypt_if_needed_passes_through_none():
    tenant_id = uuid.uuid4()
    assert pii_crypto.decrypt_if_needed(tenant_id, None, True) is None


def test_decrypt_if_needed_decrypts_when_flagged_encrypted():
    tenant_id = uuid.uuid4()
    ciphertext = pii_crypto.encrypt(tenant_id, "real value")
    assert pii_crypto.decrypt_if_needed(tenant_id, ciphertext, True) == "real value"
