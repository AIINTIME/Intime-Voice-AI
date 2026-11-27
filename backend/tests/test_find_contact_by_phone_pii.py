"""app/livekit/worker.py::_find_contact_by_phone — matching an inbound caller's number against
the Contacts list. Contact PII encryption broke this silently (an encrypted row's phone column is
ciphertext, which a SQL exact/suffix match can never equal a plaintext caller number) unless the
encrypted subset is decrypted and compared separately — this is exactly that fallback path.

Same safety rule as test_force_end_call.py: NEVER touches settings.database_url — only an
explicit, separate TEST_DATABASE_URL, skipped entirely if unset or unreachable.
"""

import os

import pytest
from cryptography.fernet import Fernet

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def db_session():
    if not TEST_DATABASE_URL:
        pytest.skip(
            "TEST_DATABASE_URL is not set — these tests deliberately never fall back to the "
            "app's real DATABASE_URL."
        )
    try:
        import psycopg

        raw_url = TEST_DATABASE_URL.replace("postgresql+psycopg://", "postgresql://")
        conn = psycopg.connect(raw_url, connect_timeout=2)
        conn.close()
    except Exception as e:
        pytest.skip(f"TEST_DATABASE_URL is not reachable ({TEST_DATABASE_URL}): {e}")

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.models.contact import Contact

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestSessionLocal()
    session.query(Contact).filter(Contact.name.like("FindByPhonePiiTest%")).delete(synchronize_session=False)
    session.commit()
    yield session
    session.rollback()
    session.query(Contact).filter(Contact.name.like("FindByPhonePiiTest%")).delete(synchronize_session=False)
    session.commit()
    session.close()


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "pii_encryption_master_key", Fernet.generate_key().decode())


def _contact(db_session, legacy_tenancy, *, phone, name="FindByPhonePiiTest Person", encrypted: bool):
    from app.models.contact import Contact
    from app.services import pii_crypto
    from app.services.tenancy import stamp_new

    contact = stamp_new(legacy_tenancy, Contact(name=name, phone=phone))
    if encrypted:
        contact.phone = pii_crypto.encrypt(contact.tenant_id, phone)
        contact.pii_encrypted = True
    db_session.add(contact)
    db_session.commit()
    return contact


def test_exact_match_on_an_encrypted_contact(db_session, legacy_tenancy):
    from app.livekit import worker

    created = _contact(db_session, legacy_tenancy, phone="+919876512345", encrypted=True)
    found = worker._find_contact_by_phone(db_session, "+919876512345", legacy_tenancy.tenant_id)
    assert found is not None and found.id == created.id


def test_last_10_digit_fallback_on_an_encrypted_contact(db_session, legacy_tenancy):
    """E.164 on file ('+91...'), caller ID shows up with a different/missing country code."""
    from app.livekit import worker

    _contact(db_session, legacy_tenancy, phone="+919876512346", encrypted=True)
    found = worker._find_contact_by_phone(db_session, "09876512346", legacy_tenancy.tenant_id)
    assert found is not None
    assert found.phone != "09876512346"  # still ciphertext in storage


def test_exact_match_on_a_legacy_plaintext_contact_still_works(db_session, legacy_tenancy):
    from app.livekit import worker

    created = _contact(db_session, legacy_tenancy, phone="+919876512347", encrypted=False)
    found = worker._find_contact_by_phone(db_session, "+919876512347", legacy_tenancy.tenant_id)
    assert found is not None and found.id == created.id


def test_no_match_returns_none_not_an_error(db_session, legacy_tenancy):
    from app.livekit import worker

    _contact(db_session, legacy_tenancy, phone="+919876512348", encrypted=True)
    assert worker._find_contact_by_phone(db_session, "+910000000000", legacy_tenancy.tenant_id) is None
    assert worker._find_contact_by_phone(db_session, None, legacy_tenancy.tenant_id) is None
