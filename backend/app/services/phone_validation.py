"""Country-aware phone number validation for the Bulk Call from CSV feature
(app/routers/bulk_calls.py) — confirms a CSV row's phone number both looks like a real number for
the country the user selected AND matches the expected length, before any call is ever attempted.

This is the "forward" direction of app/services/phone_country.py's existing prefix table (which
only goes phone -> country, for a dashboard chart) — same ~19-country set, inverted into
country -> {dial_code, expected local-number length}. Not an exhaustive libphonenumber-style
validator (no such library is installed anywhere in this project) — deliberately simple,
length-based checks for the countries this product's ICP realistically dials, matching
phone_country.py's own stated scope.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class CountryPhoneRule:
    iso: str
    name: str
    dial_code: str  # e.g. "+91"
    local_digits: int  # expected digit count AFTER the dial code


COUNTRY_RULES: list[CountryPhoneRule] = [
    CountryPhoneRule("IN", "India", "+91", 10),
    CountryPhoneRule("US", "United States of America", "+1", 10),
    CountryPhoneRule("GB", "United Kingdom", "+44", 10),
    CountryPhoneRule("AE", "United Arab Emirates", "+971", 9),
    CountryPhoneRule("SG", "Singapore", "+65", 8),
    CountryPhoneRule("AU", "Australia", "+61", 9),
    CountryPhoneRule("DE", "Germany", "+49", 10),
    CountryPhoneRule("PH", "Philippines", "+63", 10),
    CountryPhoneRule("SA", "Saudi Arabia", "+966", 9),
    CountryPhoneRule("ZA", "South Africa", "+27", 9),
    CountryPhoneRule("MY", "Malaysia", "+60", 9),
    CountryPhoneRule("ID", "Indonesia", "+62", 10),
    CountryPhoneRule("NG", "Nigeria", "+234", 10),
    CountryPhoneRule("BR", "Brazil", "+55", 11),
    CountryPhoneRule("FR", "France", "+33", 9),
    CountryPhoneRule("KE", "Kenya", "+254", 9),
    CountryPhoneRule("QA", "Qatar", "+974", 8),
    CountryPhoneRule("NZ", "New Zealand", "+64", 9),
    CountryPhoneRule("IE", "Ireland", "+353", 9),
]

_BY_ISO: dict[str, CountryPhoneRule] = {r.iso: r for r in COUNTRY_RULES}


def get_country_rule(country_iso: str) -> CountryPhoneRule | None:
    return _BY_ISO.get(country_iso.upper())


def _digits_only(raw: str) -> str:
    return "".join(ch for ch in raw if ch.isdigit())


def validate_phone_for_country(raw: str, country_iso: str) -> tuple[bool, str | None, str | None]:
    """Returns (is_valid, normalized_e164_or_None, error_message_or_None).

    Accepts a phone number typed with or without the leading "+", with or without the country's
    own dial code already present, and with common separators (spaces, dashes, parens) — all
    stripped before checking. A leading "0" right after the dial code (a common local-dialing
    habit, e.g. "0" before a UK number) is dropped, since it's never part of the real E.164 number.
    """
    rule = get_country_rule(country_iso)
    if rule is None:
        return False, None, f"Unsupported country code '{country_iso}'"

    if not raw or not raw.strip():
        return False, None, "Phone number is missing"

    digits = _digits_only(raw)
    dial_digits = rule.dial_code.lstrip("+")
    expected_with_code = len(dial_digits) + rule.local_digits

    # Only treat the dial code as already present when the TOTAL digit count matches exactly —
    # a naive "starts with the dial code's digits" check is a real false-positive risk for
    # countries whose local numbers can themselves start with the same digits (e.g. many Indian
    # mobile numbers start with "91...", identical to the +91 dial code's own digits).
    if len(digits) == expected_with_code and digits.startswith(dial_digits):
        local = digits[len(dial_digits) :]
    elif len(digits) == rule.local_digits + 1 and digits.startswith("0"):
        local = digits[1:]  # common local-dialing convention (e.g. a leading 0 before a UK number)
    else:
        local = digits

    if len(local) != rule.local_digits:
        return (
            False,
            None,
            f"'{raw}' doesn't look like a valid {rule.name} number — expected {rule.local_digits} "
            f"digits after {rule.dial_code} (e.g. {rule.dial_code}{'9' * rule.local_digits})",
        )

    return True, f"{rule.dial_code}{local}", None
