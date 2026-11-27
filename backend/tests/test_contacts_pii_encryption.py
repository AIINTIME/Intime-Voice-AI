"""Contact PII encryption end to end through the real router functions (app/routers/contacts.py):
create/update encrypt, get/list decrypt for display, and the decrypt-and-filter+paginate search
path that replaced SQL ILIKE once a row's name/phone can be ciphertext.

Same safety rule as test_force_end_call.py: NEVER touches settings.database_url — only an
explicit, separate TEST_DATABASE_URL, skipped entirely if unset or unreachable. Uses the
legacy_tenancy fixture (conftest.py) so get_scoped/scope resolve to plain, untenanted lookups —
this file is about the encryption behavior, not tenancy itself (already covered elsewhere).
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
    session.query(Contact).filter(Contact.name.like("PiiTest%")).delete(synchronize_session=False)
    session.commit()
    yield session
    session.rollback()
    session.query(Contact).filter(Contact.name.like("PiiTest%")).delete(synchronize_session=False)
    session.commit()
    session.close()


@pytest.fixture(autouse=True)
def _master_key(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "pii_encryption_master_key", Fernet.generate_key().decode())


def _create(db_session, legacy_tenancy, *, name="PiiTest Keshav", phone="+919876543210", email="k@example.com"):
    from app.routers import contacts as contacts_router
    from app.schemas.contact import ContactCreate

    return contacts_router.create_contact(
        ContactCreate(name=name, phone=phone, email=email), db=db_session, ctx=legacy_tenancy
    )


def test_create_stores_ciphertext_but_returns_the_real_values(db_session, legacy_tenancy):
    from app.models.contact import Contact

    out = _create(db_session, legacy_tenancy)
    assert out.name == "PiiTest Keshav"
    assert out.phone == "+919876543210"
    assert out.email == "k@example.com"

    row = db_session.get(Contact, out.id)
    assert row.pii_encrypted is True
    assert row.name != "PiiTest Keshav"
    assert row.phone != "+919876543210"
    assert row.email != "k@example.com"


def test_get_contact_decrypts_for_display(db_session, legacy_tenancy):
    from app.routers import contacts as contacts_router

    created = _create(db_session, legacy_tenancy)
    detail = contacts_router.get_contact(created.id, db=db_session, ctx=legacy_tenancy)
    assert detail.name == "PiiTest Keshav"
    assert detail.phone == "+919876543210"


def test_update_touching_only_phone_reencrypts_only_phone_on_an_already_encrypted_row(db_session, legacy_tenancy):
    from app.models.contact import Contact
    from app.routers import contacts as contacts_router
    from app.schemas.contact import ContactUpdate

    created = _create(db_session, legacy_tenancy)
    row_before = db_session.get(Contact, created.id)
    name_ciphertext_before = row_before.name

    updated = contacts_router.update_contact(
        created.id, ContactUpdate(phone="+911111111111"), db=db_session, ctx=legacy_tenancy
    )
    assert updated.phone == "+911111111111"
    assert updated.name == "PiiTest Keshav"  # unchanged, still decrypts correctly

    row_after = db_session.get(Contact, created.id)
    assert row_after.name == name_ciphertext_before  # not re-encrypted (would differ: Fernet includes a fresh IV/timestamp)
    assert row_after.phone != "+911111111111"  # new value is ciphertext, not plaintext


def test_update_on_a_legacy_plaintext_row_encrypts_all_three_fields_together(db_session, legacy_tenancy):
    """A row created before this feature shipped (pii_encrypted=False, real plaintext columns) —
    editing just one PII field must not leave the untouched fields as plaintext under a
    pii_encrypted=True row, or a future read would try (and fail) to decrypt real plaintext."""
    from app.models.contact import Contact
    from app.routers import contacts as contacts_router
    from app.schemas.contact import ContactUpdate
    from app.services.tenancy import stamp_new

    legacy = stamp_new(legacy_tenancy, Contact(name="PiiTest Legacy", phone="+912222222222", email="legacy@example.com"))
    db_session.add(legacy)
    db_session.commit()
    assert legacy.pii_encrypted is False

    updated = contacts_router.update_contact(
        legacy.id, ContactUpdate(phone="+913333333333"), db=db_session, ctx=legacy_tenancy
    )
    assert updated.phone == "+913333333333"
    assert updated.name == "PiiTest Legacy"  # still correct, now via decryption
    assert updated.email == "legacy@example.com"

    row = db_session.get(Contact, legacy.id)
    assert row.pii_encrypted is True
    assert row.name != "PiiTest Legacy"  # moved to ciphertext even though this update didn't touch it
    assert row.email != "legacy@example.com"


def test_search_finds_both_legacy_plaintext_and_encrypted_contacts(db_session, legacy_tenancy):
    """The decrypt-and-filter search path — ILIKE can't see through ciphertext any more, so a
    mixed legacy+encrypted result set has to be found by decrypting in Python instead."""
    from app.models.contact import Contact
    from app.routers import contacts as contacts_router
    from app.services.tenancy import stamp_new

    _create(db_session, legacy_tenancy, name="PiiTest Encrypted Match", phone="+919000000001")
    legacy = stamp_new(legacy_tenancy, Contact(name="PiiTest Legacy Match", phone="+919000000002", email=None))
    db_session.add(legacy)
    _create(db_session, legacy_tenancy, name="PiiTest Nomatch", phone="+919000000003")
    db_session.commit()

    result = contacts_router.list_contacts(search="match", page=1, page_size=25, db=db_session, ctx=legacy_tenancy)
    names = {c.name for c in result.contacts}
    assert names == {"PiiTest Encrypted Match", "PiiTest Legacy Match"}
    assert result.total == 2


def test_search_pagination_slices_the_decrypted_filtered_results(db_session, legacy_tenancy):
    from app.routers import contacts as contacts_router

    for i in range(5):
        _create(db_session, legacy_tenancy, name=f"PiiTest Page {i}", phone=f"+9190000001{i:02d}")
    db_session.commit()

    page1 = contacts_router.list_contacts(search="PiiTest Page", page=1, page_size=2, db=db_session, ctx=legacy_tenancy)
    page2 = contacts_router.list_contacts(search="PiiTest Page", page=2, page_size=2, db=db_session, ctx=legacy_tenancy)
    assert page1.total == 5
    assert len(page1.contacts) == 2
    assert len(page2.contacts) == 2
    assert {c.id for c in page1.contacts}.isdisjoint({c.id for c in page2.contacts})
