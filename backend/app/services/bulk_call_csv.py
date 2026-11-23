"""CSV parsing for the Bulk Call from CSV feature — parses an uploaded file into plain row dicts.
No CSV library is added (matches this backend's existing convention — the only other CSV usage
in this codebase, app/routers/calls.py's export endpoint, also uses the stdlib `csv` module).
"""

import csv
import io
import re

from app.services.call_context import clean_custom_fields

# Case-insensitive header aliases a CSV column name is matched against, in priority order per field.
# Headers are normalised first (see _normalize_header), so "Phone_No.", "phone-no" and "PHONE NO" all match "phone no".
_HEADER_ALIASES: dict[str, list[str]] = {
    "phone": [
        "phone", "phone number", "phone no", "mobile", "mobile number", "mobile no", "number",
        "contact number", "contact no", "telephone", "telephone number", "cell", "cell number",
    ],
    "name": ["name", "full name", "contact name", "customer name"],
    "email": ["email", "email address"],
    "tags": ["tags", "tag"],
}

# Shown to the user when no phone column is found.
ACCEPTED_PHONE_HEADERS: list[str] = ["phone", "phone number", "mobile", "mobile number", "contact number"]


def _normalize_header(header: str) -> str:
    # Underscores, dots and hyphens count as spaces ("Phone_No." -> "phone no"); extra spaces collapse.
    return re.sub(r"\s+", " ", re.sub(r"[_.\-]+", " ", header.strip().lower())).strip()


def _sniff_delimiter(text: str) -> str:
    """Excel in many regions saves "CSV" with semicolons (or tabs). Pick the delimiter that the header line uses most."""
    first_line = text.split("\n", 1)[0]
    counts = {d: first_line.count(d) for d in (",", ";", "\t")}
    best = max(counts, key=lambda d: counts[d])
    return best if counts[best] > 0 else ","


def _open_reader(raw: bytes) -> csv.DictReader:
    text = raw.decode("utf-8-sig")  # tolerates a UTF-8 BOM, common from Excel-exported CSVs
    return csv.DictReader(io.StringIO(text), delimiter=_sniff_delimiter(text))


def _field_for_headers(headers: list[str]) -> dict[str, str]:
    field_for_header: dict[str, str] = {}
    for header in headers:
        normalized = _normalize_header(header)
        for field, aliases in _HEADER_ALIASES.items():
            if normalized in aliases:
                field_for_header[header] = field
                break
    return field_for_header


def inspect_headers(raw: bytes) -> tuple[list[str], bool]:
    """Returns (column names found in the file's first line, whether one of them is a recognised phone column).
    May raise UnicodeDecodeError, like parse_bulk_call_csv."""
    headers = [h.strip() for h in (_open_reader(raw).fieldnames or []) if h and h.strip()]
    return headers, "phone" in _field_for_headers(headers).values()


def parse_bulk_call_csv(raw: bytes) -> list[dict]:
    """Returns a list of {phone, name, email, tags, custom} dicts, one per CSV row (header row excluded); `custom` holds
    every other column as a cleaned key/value mapping (see app/services/call_context.py).
    `phone` is the raw, unvalidated string from the file — validation happens separately in
    phone_validation.py. Missing optional columns simply come back as None/empty.
    Rows that are completely empty at the END of the file (Excel often leaves them) are dropped; empty rows in the
    middle are kept so every row number still matches the spreadsheet."""
    reader = _open_reader(raw)
    field_for_header = _field_for_headers(list(reader.fieldnames or []))

    rows: list[dict] = []
    for raw_row in reader:
        row = {"phone": None, "name": None, "email": None, "tags": None, "custom": {}}
        custom: dict[str, str] = {}
        for header, value in raw_row.items():
            if header is None or value is None or not isinstance(value, str):
                continue  # short row / overflow cells (csv puts extra cells under a None key)
            field = field_for_header.get(header)
            value = value.strip()
            if not value:
                continue
            if field is None:
                # Any other column becomes a {{context.<column>}} value for this person ("WhatsApp No" ->
                # whatsapp_no); invalid / reserved / excess columns are dropped by clean_custom_fields.
                custom[header] = value
            elif field == "tags":
                row["tags"] = [t.strip() for t in value.replace(";", ",").split(",") if t.strip()]
            else:
                row[field] = value
        row["custom"] = clean_custom_fields(custom)
        rows.append(row)
    while rows and not any(rows[-1][k] for k in ("phone", "name", "email", "tags", "custom")):
        rows.pop()
    return rows
