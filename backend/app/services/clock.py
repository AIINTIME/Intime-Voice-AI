"""The agent's clock: today's date/time in a given time zone, plus the prompt block that tells the agent
how to use it.

WHY: a voice agent's LLM has no clock, so "tomorrow at 5" was resolved from its training memory (wrong
date), and an n8n calendar Tool then booked that wrong date. Time-zone arithmetic is also something
LLMs get wrong, so the maths lives here in code: the agent asks the caller which zone they want, then
calls the `get_current_time` tool (agent_session.build_clock_tools) to learn the real local date/time.

Pure functions only (no DB / LiveKit imports) so they're cheap to test.
"""

from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DEFAULT_TIMEZONE = "Asia/Kolkata"

# What callers actually say -> IANA name. Keys are lower-case, punctuation-free.
_ALIASES = {
    "ist": "Asia/Kolkata", "india": "Asia/Kolkata", "indian": "Asia/Kolkata", "kolkata": "Asia/Kolkata",
    "calcutta": "Asia/Kolkata", "delhi": "Asia/Kolkata", "mumbai": "Asia/Kolkata", "bangalore": "Asia/Kolkata",
    "est": "America/New_York", "edt": "America/New_York", "eastern": "America/New_York",
    "new york": "America/New_York", "newyork": "America/New_York", "boston": "America/New_York",
    "miami": "America/New_York", "washington": "America/New_York", "atlanta": "America/New_York",
    "cst": "America/Chicago", "cdt": "America/Chicago", "central": "America/Chicago",
    "chicago": "America/Chicago", "dallas": "America/Chicago", "houston": "America/Chicago",
    "mst": "America/Denver", "mdt": "America/Denver", "mountain": "America/Denver", "denver": "America/Denver",
    "pst": "America/Los_Angeles", "pdt": "America/Los_Angeles", "pacific": "America/Los_Angeles",
    "los angeles": "America/Los_Angeles", "san francisco": "America/Los_Angeles", "seattle": "America/Los_Angeles",
    "california": "America/Los_Angeles",
    "toronto": "America/Toronto", "vancouver": "America/Vancouver",
    "uk": "Europe/London", "london": "Europe/London", "gmt": "Europe/London", "bst": "Europe/London",
    "britain": "Europe/London",
    "utc": "UTC",
    "cet": "Europe/Paris", "paris": "Europe/Paris", "berlin": "Europe/Berlin", "europe": "Europe/Paris",
    "dubai": "Asia/Dubai", "uae": "Asia/Dubai", "gulf": "Asia/Dubai", "gst": "Asia/Dubai",
    "singapore": "Asia/Singapore", "sgt": "Asia/Singapore",
    "hong kong": "Asia/Hong_Kong", "tokyo": "Asia/Tokyo", "japan": "Asia/Tokyo", "jst": "Asia/Tokyo",
    "dhaka": "Asia/Dhaka", "bangladesh": "Asia/Dhaka", "karachi": "Asia/Karachi", "pakistan": "Asia/Karachi",
    "kathmandu": "Asia/Kathmandu", "nepal": "Asia/Kathmandu", "colombo": "Asia/Colombo",
    "sydney": "Australia/Sydney", "melbourne": "Australia/Melbourne", "aest": "Australia/Sydney",
    "auckland": "Pacific/Auckland", "new zealand": "Pacific/Auckland",
    "johannesburg": "Africa/Johannesburg", "south africa": "Africa/Johannesburg",
}


def resolve_timezone(name: str | None) -> ZoneInfo | None:
    """IANA name or a common spoken alias -> ZoneInfo; None when it can't be understood."""
    raw = (name or "").strip()
    if not raw:
        return None
    key = " ".join(raw.lower().replace(".", " ").replace(",", " ").replace("time", " ").replace("zone", " ").split())
    candidates = [raw, raw.replace(" ", "_"), _ALIASES.get(key), _ALIASES.get(key.replace(" ", ""))]
    for cand in candidates:
        if not cand:
            continue
        try:
            return ZoneInfo(cand)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            continue
    return None


def default_zone(name: str | None) -> ZoneInfo:
    return resolve_timezone(name) or ZoneInfo(DEFAULT_TIMEZONE)


def _offset(dt: datetime) -> str:
    s = dt.strftime("%z")  # +0530
    return f"{s[:3]}:{s[3:]}"


def current_time_info(zone: ZoneInfo, now: datetime | None = None) -> dict:
    local = (now or datetime.now(timezone.utc)).astimezone(zone)
    return {
        "timezone": zone.key,
        "weekday": local.strftime("%A"),
        "date": f"{local.day} {local.strftime('%B %Y')}",
        "time": local.strftime("%I:%M %p").lstrip("0"),
        "iso": local.replace(microsecond=0).isoformat(),
        "utc_offset": _offset(local),
    }


def describe_now(zone: ZoneInfo, now: datetime | None = None) -> str:
    i = current_time_info(zone, now)
    return f"{i['weekday']}, {i['date']}, {i['time']} ({i['timezone']}, UTC{i['utc_offset']})"


def clock_prompt_block(zone_name: str | None, now: datetime | None = None) -> str:
    zone = default_zone(zone_name)
    return (
        "\n\nCURRENT DATE AND TIME: right now it is " + describe_now(zone, now) + ". This is your business's "
        "time zone. Never guess today's date; use this or the get_current_time tool.\n"
        "DATES AND TIMES — follow whenever a caller mentions a day or time (\"today\", \"tomorrow\", \"next "
        "Friday\", \"at 5\") or you book, schedule or send anything with a date:\n"
        "1. If it is not already clear, ask which time zone they want, e.g. \"Should I use India time, or your "
        "local time? Which city are you in?\" If they have no preference, use the business time zone above.\n"
        "2. Call get_current_time with that zone to learn today's real date and time there before working out "
        "\"today\" or \"tomorrow\". Do not do time-zone arithmetic yourself.\n"
        "3. Before booking, say the full weekday, date, time AND time zone aloud and wait for a clear yes.\n"
        "4. When a tool needs a date/time, send ISO 8601 with the UTC offset (for example "
        "2026-11-11T17:00:00-05:00) and the time zone name."
    )
