import pytest
"""Tests for Bulk Call from CSV (2026-10-13) — a new way to trigger outbound calls directly from
an uploaded CSV, without ever saving the rows as Contact records. No real DB/LiveKit/network calls;
mirrors tests/test_agent_routing_rules.py's and tests/test_recording.py's mocking approach.
"""

import uuid
from unittest.mock import MagicMock, patch

from app.routers import bulk_calls
from app.services.bulk_call_csv import parse_bulk_call_csv
from app.services.phone_validation import validate_phone_for_country

pytestmark = pytest.mark.usefixtures("legacy_tenancy")


# --- phone_validation.py --------------------------------------------------------------------


def test_valid_india_number_without_prefix():
    is_valid, normalized, error = validate_phone_for_country("9876543210", "IN")
    assert is_valid is True
    assert normalized == "+919876543210"
    assert error is None


def test_valid_india_number_with_plus_prefix():
    is_valid, normalized, error = validate_phone_for_country("+919876543210", "IN")
    assert is_valid is True
    assert normalized == "+919876543210"


def test_invalid_wrong_digit_count():
    is_valid, normalized, error = validate_phone_for_country("12345", "IN")
    assert is_valid is False
    assert normalized is None
    assert "India" in error and "+91" in error


def test_unsupported_country_code():
    is_valid, normalized, error = validate_phone_for_country("123456789", "ZZ")
    assert is_valid is False
    assert "Unsupported" in error


def test_missing_phone():
    is_valid, normalized, error = validate_phone_for_country("", "IN")
    assert is_valid is False
    assert "missing" in error.lower()


def test_other_supported_countries():
    assert validate_phone_for_country("2012345678", "US")[0] is True
    assert validate_phone_for_country("7911123456", "GB")[0] is True
    assert validate_phone_for_country("512345678", "AU")[0] is True


# --- bulk_call_csv.py ------------------------------------------------------------------------


def test_parse_csv_maps_header_variations():
    csv_bytes = (
        b"Full Name,Phone Number,Email,Tags\n"
        b"John Doe,+919876543210,john@x.com,vip;lead\n"
        b"Jane,9123456780,,\n"
    )
    rows = parse_bulk_call_csv(csv_bytes)
    assert rows == [
        {"phone": "+919876543210", "name": "John Doe", "email": "john@x.com", "tags": ["vip", "lead"], "custom": {}},
        {"phone": "9123456780", "name": "Jane", "email": None, "tags": None, "custom": {}},
    ]


def test_parse_csv_recognizes_mobile_header_alias():
    csv_bytes = b"Mobile,Contact Name\n9876543210,Bob\n"
    rows = parse_bulk_call_csv(csv_bytes)
    assert rows == [{"phone": "9876543210", "name": "Bob", "email": None, "tags": None, "custom": {}}]


def test_parse_csv_handles_utf8_bom():
    csv_bytes = "﻿Phone,Name\n9876543210,X\n".encode("utf-8")
    rows = parse_bulk_call_csv(csv_bytes)
    assert rows[0]["phone"] == "9876543210"


# --- bulk_calls.py router logic --------------------------------------------------------------


def test_validate_rows_flags_invalid_and_valid_rows():
    rows = [{"phone": "9876543210", "name": "A"}, {"phone": "123", "name": "B"}]
    results = bulk_calls._validate_rows(rows, "IN")
    assert results[0].valid is True
    assert results[1].valid is False
    assert results[1].error is not None


def test_bulk_validate_never_calls_dial_or_queue():
    with patch.object(bulk_calls, "dial_or_queue") as mock_dial:
        rows = [{"phone": "9876543210", "name": "A"}]
        results = bulk_calls._validate_rows(rows, "IN")
        assert results[0].valid is True
    mock_dial.assert_not_called()


def test_place_bulk_calls_blocks_whole_batch_when_any_row_invalid():
    from fastapi import HTTPException, UploadFile
    import io

    csv_bytes = b"Phone,Name\n9876543210,Good\nbad,Bad\n"
    upload = UploadFile(filename="x.csv", file=io.BytesIO(csv_bytes))
    db = MagicMock()

    with patch.object(bulk_calls, "dial_or_queue") as mock_dial:
        try:
            bulk_calls.place_bulk_calls(upload, country="IN", agent_id=str(uuid.uuid4()), db=db)
            assert False, "expected HTTPException"
        except HTTPException as e:
            assert e.status_code == 400
    mock_dial.assert_not_called()


def test_place_bulk_calls_dials_every_valid_row_with_no_contact_id():
    from fastapi import UploadFile
    import io

    csv_bytes = b"Phone,Name\n9876543210,Alice\n9123456780,Bob\n"
    upload = UploadFile(filename="x.csv", file=io.BytesIO(csv_bytes))
    db = MagicMock()
    agent_id = uuid.uuid4()

    fake_result = MagicMock(status="placed", call_id=uuid.uuid4(), scheduled_call_id=None, error=None)

    with (
        patch.object(bulk_calls, "resolve_outbound_caller_number", return_value="+911234567890"),
        patch.object(bulk_calls, "reap_stale_active_call"),
        patch.object(bulk_calls, "dial_or_queue", return_value=(fake_result, 1)) as mock_dial,
    ):
        response = bulk_calls.place_bulk_calls(upload, country="IN", agent_id=str(agent_id), db=db)

    assert len(response.results) == 2
    assert mock_dial.call_count == 2
    for call_args in mock_dial.call_args_list:
        assert call_args.kwargs["contact_id"] is None
        assert call_args.kwargs["agent_id"] == agent_id
    assert mock_dial.call_args_list[0].kwargs["caller_name"] == "Alice"
    assert mock_dial.call_args_list[1].kwargs["caller_name"] == "Bob"


def test_place_bulk_calls_queues_instead_of_dialing_above_sync_threshold(monkeypatch):
    """2026-10-15: a batch larger than bulk_call_sync_threshold must never dial inline — a 371-row
    file previously kept the request open long enough to trip a real nginx 504. Above the
    threshold, every row becomes a pending ScheduledCall instead, and dial_or_queue (which is what
    actually dials) must never be called."""
    from fastapi import UploadFile
    import io

    monkeypatch.setattr(bulk_calls.settings, "bulk_call_sync_threshold", 20)
    row_count = 25
    csv_bytes = b"Phone,Name\n" + b"".join(f"98765432{i:02d},Row{i}\n".encode() for i in range(row_count))
    upload = UploadFile(filename="x.csv", file=io.BytesIO(csv_bytes))
    db = MagicMock()
    agent_id = uuid.uuid4()

    with (
        patch.object(bulk_calls, "resolve_outbound_caller_number", return_value="+911234567890"),
        patch.object(bulk_calls, "reap_stale_active_call"),
        patch.object(bulk_calls, "dial_or_queue") as mock_dial,
    ):
        response = bulk_calls.place_bulk_calls(upload, country="IN", agent_id=str(agent_id), db=db)

    mock_dial.assert_not_called()
    assert len(response.results) == row_count
    assert all(r.status == "queued" for r in response.results)
    assert all(r.call_id is None for r in response.results)
    assert db.add.call_count == row_count
    # Every queued row really is a ScheduledCall, pending, scheduled for "now" (immediately due —
    # the scheduler poller picks it up on its very next tick), not saved against a Contact.
    added = [call.args[0] for call in db.add.call_args_list]
    assert all(isinstance(row, bulk_calls.ScheduledCall) for row in added)
    assert all(row.status == "pending" and row.contact_id is None and row.agent_id == agent_id for row in added)


def test_place_bulk_calls_dials_inline_at_exactly_the_sync_threshold(monkeypatch):
    """The boundary itself (exactly threshold rows) must still take the real-time dial path, not
    the queued path — only rows strictly ABOVE the threshold get queued."""
    from fastapi import UploadFile
    import io

    monkeypatch.setattr(bulk_calls.settings, "bulk_call_sync_threshold", 2)
    csv_bytes = b"Phone,Name\n9876543210,Alice\n9123456780,Bob\n"
    upload = UploadFile(filename="x.csv", file=io.BytesIO(csv_bytes))
    db = MagicMock()
    agent_id = uuid.uuid4()
    fake_result = MagicMock(status="placed", call_id=uuid.uuid4(), scheduled_call_id=None, error=None)

    with (
        patch.object(bulk_calls, "resolve_outbound_caller_number", return_value="+911234567890"),
        patch.object(bulk_calls, "reap_stale_active_call"),
        patch.object(bulk_calls, "dial_or_queue", return_value=(fake_result, 1)) as mock_dial,
    ):
        response = bulk_calls.place_bulk_calls(upload, country="IN", agent_id=str(agent_id), db=db)

    assert mock_dial.call_count == 2
    assert all(r.status == "placed" for r in response.results)


def test_place_bulk_calls_400s_when_agent_has_no_outbound_number():
    from fastapi import HTTPException, UploadFile
    import io

    csv_bytes = b"Phone,Name\n9876543210,Alice\n"
    upload = UploadFile(filename="x.csv", file=io.BytesIO(csv_bytes))
    db = MagicMock()

    with (
        patch.object(bulk_calls, "resolve_outbound_caller_number", return_value=None),
        patch.object(bulk_calls, "dial_or_queue") as mock_dial,
    ):
        try:
            bulk_calls.place_bulk_calls(upload, country="IN", agent_id=str(uuid.uuid4()), db=db)
            assert False, "expected HTTPException"
        except HTTPException as e:
            assert e.status_code == 400
    mock_dial.assert_not_called()


# --- header recognition, delimiters, file-level errors (phone column not found) ----------------


def _upload(csv_bytes: bytes):
    import io

    from fastapi import UploadFile

    return UploadFile(filename="x.csv", file=io.BytesIO(csv_bytes))


def test_parse_csv_recognizes_more_phone_header_spellings():
    for header in ("Phone No", "Phone No.", "Mobile No", "Phone_Number", "contact-no", "  PHONE   NO  ", "Telephone"):
        rows = parse_bulk_call_csv(f"Name,{header}\nAsha,9876543210\n".encode())
        assert rows[0]["phone"] == "9876543210", header


def test_parse_csv_reads_semicolon_and_tab_files():
    assert parse_bulk_call_csv(b"Name;Phone\nAsha;9876543210\n")[0]["phone"] == "9876543210"
    assert parse_bulk_call_csv(b"Name\tPhone\nAsha\t9876543210\n")[0]["phone"] == "9876543210"


def test_parse_csv_drops_only_trailing_empty_rows():
    rows = parse_bulk_call_csv(b"Phone,Name\n9876543210,A\n,\n9123456780,B\n,\n,\n")
    assert [r["phone"] for r in rows] == ["9876543210", None, "9123456780"]  # middle blank kept: row numbers still match the sheet


def test_whatsapp_no_column_is_not_mistaken_for_the_phone_column():
    from app.services.bulk_call_csv import inspect_headers

    assert inspect_headers(b"Name,WhatsApp No\nAsha,9876543210\n") == (["Name", "WhatsApp No"], False)


def test_validate_reports_one_clear_error_when_no_phone_column():
    from fastapi import HTTPException

    try:
        bulk_calls.bulk_validate(_upload(b"Full Name,City\nAsha,Pune\nBen,Delhi\n"), country="IN")
        assert False, "expected HTTPException"
    except HTTPException as e:
        assert e.status_code == 400
        assert "No phone column found" in e.detail
        assert "Full Name" in e.detail and "City" in e.detail  # lists what the file actually has


def test_validate_rejects_unreadable_and_empty_files():
    from fastapi import HTTPException

    for data, expected in ((b"\xff\xfeP\x00h\x00", "Couldn't read"), (b"", "empty"), (b"Phone,Name\n", "no rows")):
        try:
            bulk_calls.bulk_validate(_upload(data), country="IN")
            assert False, "expected HTTPException"
        except HTTPException as e:
            assert e.status_code == 400
            assert expected in e.detail, (data, e.detail)


def test_validate_works_for_a_phone_no_header_and_ignores_trailing_blank_rows():
    resp = bulk_calls.bulk_validate(_upload(b"Name,Phone No\nAsha,9876543210\n,\n,\n"), country="IN")
    assert resp.all_valid is True
    assert len(resp.results) == 1


def test_place_bulk_calls_with_no_phone_column_places_nothing():
    from fastapi import HTTPException

    with patch.object(bulk_calls, "dial_or_queue") as mock_dial:
        try:
            bulk_calls.place_bulk_calls(_upload(b"Name,City\nAsha,Pune\n"), country="IN", agent_id=str(uuid.uuid4()), db=MagicMock())
            assert False, "expected HTTPException"
        except HTTPException as e:
            assert e.status_code == 400
    mock_dial.assert_not_called()
