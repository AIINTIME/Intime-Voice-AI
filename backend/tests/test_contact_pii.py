"""app/services/contact_pii.py's plain_name/plain_phone/plain_email — the one place every real
call site should go through instead of reading contact.name/phone/email directly. Uses a
SimpleNamespace fake rather than a real Contact row (contact_pii's functions only touch
tenant_id/pii_encrypted/name/phone/email, by attribute, not by SQLAlchemy identity)."""

import uuid
from types import SimpleNamespace

import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.services import contact_pii, pii_crypto


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    monkeypatch.setattr(settings, "pii_encryption_master_key", Fernet.generate_key().decode())


def _contact(tenant_id, *, encrypted: bool, name="Keshav", phone="+919876543210", email="k@example.com"):
    if encrypted:
        name = pii_crypto.encrypt(tenant_id, name)
        phone = pii_crypto.encrypt(tenant_id, phone)
        email = pii_crypto.encrypt(tenant_id, email) if email else None
    return SimpleNamespace(tenant_id=tenant_id, pii_encrypted=encrypted, name=name, phone=phone, email=email)


def test_legacy_plaintext_contact_passes_through_unchanged():
    tenant_id = uuid.uuid4()
    contact = _contact(tenant_id, encrypted=False)
    assert contact_pii.plain_name(contact) == "Keshav"
    assert contact_pii.plain_phone(contact) == "+919876543210"
    assert contact_pii.plain_email(contact) == "k@example.com"


def test_encrypted_contact_is_decrypted():
    tenant_id = uuid.uuid4()
    contact = _contact(tenant_id, encrypted=True)
    assert contact_pii.plain_name(contact) == "Keshav"
    assert contact_pii.plain_phone(contact) == "+919876543210"
    assert contact_pii.plain_email(contact) == "k@example.com"


def test_encrypted_contact_with_no_email_stays_none():
    tenant_id = uuid.uuid4()
    contact = _contact(tenant_id, encrypted=True, email=None)
    assert contact_pii.plain_email(contact) is None
