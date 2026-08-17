"""Best-effort E.164 calling-code -> country name lookup, used only to aggregate real call
volume by country for the dashboard globe. Names match the `NAME` property in
frontend/public/data/world-countries.geojson exactly (checked against the same country set
the old mock data used) — covers the countries this product's ICP is realistically calling,
not an exhaustive world list."""

_PREFIX_TO_COUNTRY: list[tuple[str, str]] = [
    ("+91", "India"),
    ("+1", "United States of America"),
    ("+44", "United Kingdom"),
    ("+971", "United Arab Emirates"),
    ("+65", "Singapore"),
    ("+61", "Australia"),
    ("+49", "Germany"),
    ("+63", "Philippines"),
    ("+966", "Saudi Arabia"),
    ("+27", "South Africa"),
    ("+60", "Malaysia"),
    ("+62", "Indonesia"),
    ("+234", "Nigeria"),
    ("+55", "Brazil"),
    ("+33", "France"),
    ("+254", "Kenya"),
    ("+974", "Qatar"),
    ("+64", "New Zealand"),
    ("+353", "Ireland"),
]
# Sorted longest-prefix-first so e.g. "+1" (US/Canada) doesn't shadow more specific prefixes.
_PREFIX_TO_COUNTRY.sort(key=lambda p: -len(p[0]))


def phone_to_country(phone: str) -> str | None:
    normalized = phone.strip().replace(" ", "").replace("-", "")
    if not normalized.startswith("+"):
        return None
    for prefix, country in _PREFIX_TO_COUNTRY:
        if normalized.startswith(prefix):
            return country
    return None
