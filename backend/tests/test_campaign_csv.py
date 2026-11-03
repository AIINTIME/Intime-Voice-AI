"""CSV audiences for campaigns: validation, de-duplication, Do-Not-Disturb matching, tags, limits.
Pure functions - no database. The people from a CSV are never written to Contacts."""

import pytest

from app.services import campaign_csv as cc
from app.services.bulk_call_csv import parse_bulk_call_csv


def _rows(text: str):
    return parse_bulk_call_csv(text.encode())


def test_digits_ignores_formatting():
    assert cc.digits("+91 99000-00001") == "919900000001"
    assert cc.digits(None) == "" and cc.digits("abc") == ""


def test_header_aliases_and_tag_separators_are_understood():
    rows = _rows('Full Name,Mobile Number,Email,Tag\nAnita,9900000001,a@x.com,"a, b; c"\n')
    assert rows[0]["name"] == "Anita" and rows[0]["phone"] == "9900000001" and rows[0]["email"] == "a@x.com"
    assert rows[0]["tags"] == ["a", "b", "c"]


def test_preview_normalises_numbers_and_reports_the_bad_rows_with_their_line_numbers():
    p = cc.build_preview(_rows("phone,name\n99000 00001,A\n12345,B\n9900000002,C\n"), "IN", set())
    assert [r["phone"] for r in p["rows"]] == ["+919900000001", "+919900000002"]
    assert p["invalid"][0]["row"] == 3 and p["invalid"][0]["phone"] == "12345"  # header is line 1, B is on line 3
    assert p["total_rows"] == 3


def test_the_same_number_in_different_formats_is_kept_once():
    p = cc.build_preview(_rows("phone,name\n99000 00001,First\n+91 9900000001,Second\n919900000001,Third\n"), "IN", set())
    assert len(p["rows"]) == 1 and p["rows"][0]["name"] == "First" and p["duplicates"] == 2


def test_numbers_matching_a_do_not_disturb_contact_are_flagged_whatever_their_format():
    p = cc.build_preview(_rows("phone\n99000 00007\n9900000008\n"), "IN", {"919900000007"})
    flags = {r["phone"]: r["dnd"] for r in p["rows"]}
    assert flags == {"+919900000007": True, "+919900000008": False} and p["dnd_matches"] == 1


def test_tags_are_cleaned_capped_and_collected():
    many = ",".join(f"t{i}" for i in range(30))
    p = cc.build_preview(_rows(f'phone,tags\n9900000001,"{many}"\n9900000002,"  vip , vip ,{"x" * 99}"\n'), "IN", set())
    assert len(p["rows"][0]["tags"]) == cc.MAX_TAGS_PER_ROW
    assert p["rows"][1]["tags"][0] == "vip" and p["rows"][1]["tags"].count("vip") == 1
    assert all(len(t) <= cc.MAX_TAG_LEN for r in p["rows"] for t in r["tags"])
    assert "vip" in p["tags"] and p["tags"] == sorted(p["tags"])


def test_names_are_length_capped():
    p = cc.build_preview(_rows(f"phone,name\n9900000001,{'n' * 500}\n"), "IN", set())
    assert len(p["rows"][0]["name"]) == cc.MAX_NAME_LEN


class _NoDb:
    """preview_csv_bytes only touches the database to read DND contacts; stub it out."""


def test_oversized_and_unreadable_files_are_refused_with_a_clear_message(monkeypatch):
    monkeypatch.setattr(cc, "flagged_dnd_digits", lambda db: set())
    with pytest.raises(cc.CsvTooLarge, match="larger than"):
        cc.preview_csv_bytes(_NoDb(), b"x" * (cc.MAX_CSV_BYTES + 1), "IN")
    with pytest.raises(ValueError, match="UTF-8"):
        cc.preview_csv_bytes(_NoDb(), b"\xff\xfe\x00\x01", "IN")
    with pytest.raises(ValueError, match="no rows"):
        cc.preview_csv_bytes(_NoDb(), b"phone,name\n", "IN")
    monkeypatch.setattr(cc, "MAX_CSV_ROWS", 2)
    with pytest.raises(cc.CsvTooLarge, match="limit"):
        cc.preview_csv_bytes(_NoDb(), b"phone\n9900000001\n9900000002\n9900000003\n", "IN")
    ok = cc.preview_csv_bytes(_NoDb(), b"phone\n9900000001\n", "IN")
    assert len(ok["rows"]) == 1
