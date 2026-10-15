"""Shared "custom date range" helper for the Calls and Dashboard list/aggregate endpoints.

start_date/end_date are interpreted as IST (Asia/Kolkata) calendar days, matching this business's
established display timezone (see frontend/src/features/calls/data/calls.ts's FIXED_TZ) rather
than UTC calendar days — so picking "Oct 14" in the UI really means IST Oct 14, not whatever UTC
Oct 14 happens to overlap with.
"""

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def ist_day_range_to_utc(start_date: date, end_date: date) -> tuple[datetime, datetime]:
    """Returns (start_utc_inclusive, end_utc_exclusive) spanning every moment of the IST calendar
    days from start_date through end_date, inclusive of end_date's entire day."""
    start_utc = datetime(start_date.year, start_date.month, start_date.day, tzinfo=IST).astimezone(timezone.utc)
    end_utc = (
        datetime(end_date.year, end_date.month, end_date.day, tzinfo=IST) + timedelta(days=1)
    ).astimezone(timezone.utc)
    return start_utc, end_utc
