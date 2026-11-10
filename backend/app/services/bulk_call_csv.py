"""CSV parsing for the Bulk Call from CSV feature — parses an uploaded file into plain row dicts.
No CSV library is added (matches this backend's existing convention — the only other CSV usage
in this codebase, app/routers/calls.py's export endpoint, also uses the stdlib `csv` module).
"""

import csv
import io

from app.services.call_context import clean_custom_fields

# Case-insensitive header aliases a CSV column name is matched against, in priority order per field.
_HEADER_ALIASES: dict[str, list[str]] = {
    "phone": ["phone", "phone number", "mobile", "mobile number", "number", "contact number"],
    "name": ["name", "full name", "contact name"],
    "email": ["email", "email address"],
    "tags": ["tags", "tag"],
}


def _normalize_header(header: str) -> str:
    return header.strip().lower()


def parse_bulk_call_csv(raw: bytes) -> list[dict]:
    """Returns a list of {phone, name, email, tags, custom} dicts, one per CSV row (header row excluded); `custom` holds
    every other column as a cleaned key/value mapping (see app/services/call_context.py).
    `phone` is the raw, unvalidated string from the file — validation happens separately in
    phone_validation.py. Missing optional columns simply come back as None/empty."""
    text = raw.decode("utf-8-sig")  # tolerates a UTF-8 BOM, common from Excel-exported CSVs
    reader = csv.DictReader(io.StringIO(text))

    field_for_header: dict[str, str] = {}
    for header in reader.fieldnames or []:
        normalized = _normalize_header(header)
        for field, aliases in _HEADER_ALIASES.items():
            if normalized in aliases:
                field_for_header[header] = field
                break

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
    return rows
