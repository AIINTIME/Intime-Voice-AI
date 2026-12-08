"""campaign_csv.py's DND check (flagged_dnd_digits / is_dnd_flagged) against encrypted contacts —
a real compliance path: a CSV campaign must not dial someone who opted out, and Contact.phone can
now be ciphertext, which the old SQL-side regexp/equality check can't see through at all.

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
    session.query(Contact).filter(Contact.name.like("DndPiiTest%")).delete(synchronize_session=False)
    session.commit()
    yield session
    session.rollback()
    session.query(Contact).filter(Contact.name.like("DndPiiTest%")).delete(synchronize_session=False)
    session.commit()
    session.close()


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "pii_encryption_master_key", Fernet.generate_key().decode())


def _dnd_contact(db_session, legacy_tenancy, *, phone, encrypted: bool):
    from app.models.contact import Contact
    from app.services import pii_crypto
    from app.services.tenancy import stamp_new

    contact = stamp_new(
        legacy_tenancy,
        Contact(name="DndPiiTest Person", phone=phone, dnd_status="flagged"),
    )
    if encrypted:
        contact.phone = pii_crypto.encrypt(contact.tenant_id, phone)
        contact.pii_encrypted = True
    db_session.add(contact)
    db_session.commit()
    return contact


def test_is_dnd_flagged_sees_through_encrypted_phone(db_session, legacy_tenancy):
    from app.services import campaign_csv

    _dnd_contact(db_session, legacy_tenancy, phone="+919876500001", encrypted=True)
    assert campaign_csv.is_dnd_flagged(db_session, "+919876500001") is True
    assert campaign_csv.is_dnd_flagged(db_session, "+919876500002") is False


def test_is_dnd_flagged_still_works_for_legacy_plaintext_phone(db_session, legacy_tenancy):
    from app.services import campaign_csv

    _dnd_contact(db_session, legacy_tenancy, phone="+919876500003", encrypted=False)
    assert campaign_csv.is_dnd_flagged(db_session, "+919876500003") is True


def test_flagged_dnd_digits_includes_both_legacy_and_encrypted_rows(db_session, legacy_tenancy):
    from app.services import campaign_csv

    _dnd_contact(db_session, legacy_tenancy, phone="+919876500004", encrypted=True)
    _dnd_contact(db_session, legacy_tenancy, phone="+919876500005", encrypted=False)

    digits = campaign_csv.flagged_dnd_digits(db_session)
    assert "919876500004" in digits
    assert "919876500005" in digits
