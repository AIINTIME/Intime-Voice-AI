from datetime import datetime, timezone

from app.services import clock

# 2026-11-10 22:00 UTC = 3:30 AM on 11 Nov in India, 5:00 PM on 10 Nov in New York.
NOW = datetime(2026, 11, 10, 22, 0, tzinfo=timezone.utc)


def test_same_instant_has_different_dates_per_zone():
    india = clock.current_time_info(clock.resolve_timezone("India"), NOW)
    ny = clock.current_time_info(clock.resolve_timezone("Eastern time"), NOW)
    assert india["date"] == "11 November 2026" and india["weekday"] == "Wednesday"
    assert ny["date"] == "10 November 2026" and ny["weekday"] == "Tuesday"
    assert india["utc_offset"] == "+05:30"
    assert ny["utc_offset"] == "-05:00"  # November: EST, not EDT
    assert ny["iso"] == "2026-11-10T17:00:00-05:00"


def test_dst_offset_in_summer():
    summer = datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc)
    assert clock.current_time_info(clock.resolve_timezone("America/New_York"), summer)["utc_offset"] == "-04:00"


def test_aliases_and_iana_names():
    assert clock.resolve_timezone("PST").key == "America/Los_Angeles"
    assert clock.resolve_timezone("New York").key == "America/New_York"
    assert clock.resolve_timezone("Pacific Time").key == "America/Los_Angeles"
    assert clock.resolve_timezone("Europe/London").key == "Europe/London"
    assert clock.resolve_timezone("dubai").key == "Asia/Dubai"


def test_unknown_or_empty_zone_is_none():
    assert clock.resolve_timezone("Narnia") is None
    assert clock.resolve_timezone("") is None
    assert clock.resolve_timezone(None) is None


def test_invalid_agent_zone_falls_back_to_india():
    assert clock.default_zone("not/a_zone").key == "Asia/Kolkata"
    assert clock.default_zone(None).key == "Asia/Kolkata"


def test_prompt_block_contains_clock_and_rules():
    block = clock.clock_prompt_block("Asia/Kolkata", NOW)
    assert "Wednesday, 11 November 2026" in block and "Asia/Kolkata" in block
    assert "get_current_time" in block and "ISO 8601" in block
