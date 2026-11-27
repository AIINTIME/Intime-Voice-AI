"""CSV audiences for outbound campaigns.

A CSV is uploaded in the campaign wizard, checked, and its people are kept ONLY inside that campaign
(`campaign_contacts`, contact_id NULL). Nothing is written to Contacts, so importing a 5,000-row file never clutters
the Contacts page. The one thing we still do with Contacts is READ it: a phone number that matches a contact marked
Do-Not-Disturb is never called, so a CSV can't be used to reach someone who opted out.
"""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.contact import Contact
from app.services import pii_crypto
from app.services.bulk_call_csv import parse_bulk_call_csv
from app.services.call_context import clean_custom_fields
from app.services.phone_validation import validate_phone_for_country

MAX_CSV_BYTES = 5 * 1024 * 1024
MAX_CSV_ROWS = 20_000
MAX_TAGS_PER_ROW = 10
MAX_TAG_LEN = 40
MAX_NAME_LEN = 150


class CsvTooLarge(ValueError):
    pass


def digits(phone: str | None) -> str:
    """Digits only, so '+91 99000-00001' and '919900000001' compare equal."""
    return re.sub(r"\D", "", phone or "")


def clean_tags(tags) -> list[str]:
    out: list[str] = []
    for t in tags or []:
        t = str(t).strip()[:MAX_TAG_LEN]
        if t and t not in out:
            out.append(t)
        if len(out) >= MAX_TAGS_PER_ROW:
            break
    return out


def build_preview(rows: list[dict], country: str, flagged_phone_digits: set[str]) -> dict:
    """Pure: turns parsed CSV rows into a preview. Valid rows come back normalised (phone in international format),
    de-duplicated by phone (first one wins), with cleaned tags. Invalid rows are listed with the reason."""
    valid: list[dict] = []
    invalid: list[dict] = []
    seen: set[str] = set()
    duplicates = 0
    dnd_matches = 0
    all_tags: list[str] = []
    for i, row in enumerate(rows):
        ok, normalized, error = validate_phone_for_country(row.get("phone") or "", country)
        if not ok:
            invalid.append({"row": i + 2, "phone": row.get("phone"), "error": error or "Invalid phone number"})  # +2: header is row 1
            continue
        key = digits(normalized)
        if key in seen:
            duplicates += 1
            continue
        seen.add(key)
        tags = clean_tags(row.get("tags"))
        for t in tags:
            if t not in all_tags:
                all_tags.append(t)
        is_dnd = key in flagged_phone_digits
        if is_dnd:
            dnd_matches += 1
        # Rows parsed from a file carry "custom"; rows re-sent by the browser (CsvRow.model_dump()) carry "custom_fields".
        custom = clean_custom_fields(row.get("custom_fields") or row.get("custom"))
        valid.append({"name": (row.get("name") or "")[:MAX_NAME_LEN], "phone": normalized, "email": row.get("email"), "tags": tags, "custom_fields": custom, "dnd": is_dnd})
    return {"total_rows": len(rows), "rows": valid, "invalid": invalid, "duplicates": duplicates, "dnd_matches": dnd_matches, "tags": sorted(all_tags)}


def flagged_dnd_digits(db: Session) -> set[str]:
    """Digits of every saved, non-deleted contact marked Do-Not-Disturb.

    Decrypts in Python rather than matching in SQL — Contact.phone may be ciphertext for a
    pii_encrypted row, which a SQL-side regexp/equality check can't see through. DND-flagged
    contacts are normally a small slice of a tenant's contacts, so decrypting all of them here
    (not the whole table) is cheap."""
    rows = db.execute(
        select(Contact.phone, Contact.pii_encrypted, Contact.tenant_id).where(
            Contact.deleted_at.is_(None), Contact.dnd_status == "flagged"
        )
    ).all()
    result = set()
    for phone, encrypted, tenant_id in rows:
        plain = pii_crypto.decrypt_if_needed(tenant_id, phone, encrypted)
        d = digits(plain)
        if d:
            result.add(d)
    return result


def is_dnd_flagged(db: Session, phone: str) -> bool:
    """Live check for ONE number (used right before dialing a CSV person)."""
    d = digits(phone)
    if not d:
        return False
    return d in flagged_dnd_digits(db)


def preview_csv_bytes(db: Session, raw: bytes, country: str) -> dict:
    """Parse + validate an uploaded file. Raises CsvTooLarge / ValueError with a message safe to show the user."""
    if len(raw) > MAX_CSV_BYTES:
        raise CsvTooLarge(f"That file is larger than {MAX_CSV_BYTES // (1024 * 1024)}MB. Split it into smaller files.")
    try:
        rows = parse_bulk_call_csv(raw)
    except UnicodeDecodeError:
        raise ValueError("Couldn't read that file. Save it as CSV (UTF-8) and try again.")
    if not rows:
        raise ValueError("That file has no rows. The first line must be the column names (phone, name, tags …).")
    if len(rows) > MAX_CSV_ROWS:
        raise CsvTooLarge(f"That file has {len(rows):,} rows; the limit is {MAX_CSV_ROWS:,} per campaign. Split it into smaller files.")
    return build_preview(rows, country, flagged_dnd_digits(db))
