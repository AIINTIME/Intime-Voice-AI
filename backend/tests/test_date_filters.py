"""Real tests for the Custom date-range IST boundary helper (2026-10-15) — backing the Calls and
Dashboard pages' new "Custom" date-filter option.
"""

from datetime import date, datetime, timezone

from app.services.date_filters import ist_day_range_to_utc


def test_single_day_spans_full_ist_calendar_day_in_utc():
    start_utc, end_utc = ist_day_range_to_utc(date(2026, 10, 14), date(2026, 10, 14))
    # IST midnight Oct 14 is 18:30 UTC Oct 13 (IST = UTC+5:30).
    assert start_utc == datetime(2026, 10, 13, 18, 30, tzinfo=timezone.utc)
    # The exclusive end is the next IST midnight, i.e. 18:30 UTC Oct 14.
    assert end_utc == datetime(2026, 10, 14, 18, 30, tzinfo=timezone.utc)


def test_multi_day_range_is_inclusive_of_end_date():
    start_utc, end_utc = ist_day_range_to_utc(date(2026, 10, 1), date(2026, 10, 10))
    assert start_utc == datetime(2026, 9, 30, 18, 30, tzinfo=timezone.utc)
    assert end_utc == datetime(2026, 10, 10, 18, 30, tzinfo=timezone.utc)
    # A call at 11:59 PM IST on the end date must fall inside [start_utc, end_utc).
    almost_midnight_ist_oct_10 = datetime(2026, 10, 10, 18, 29, tzinfo=timezone.utc)
    assert start_utc <= almost_midnight_ist_oct_10 < end_utc
