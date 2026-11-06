"""Landing-page demo call: India-only number check + rate limiter (app/routers/public_demo.py)."""

import pytest

pd = pytest.importorskip("app.routers.public_demo", reason="requires the full backend dependencies")


@pytest.mark.parametrize(
    "raw",
    ["+919876543210", "98765 43210", "+91 98765-43210", "919876543210", "00919876543210", "(98765) 43210"],
)
def test_indian_mobiles_normalise_to_e164(raw):
    assert pd.normalize_indian_number(raw) == "+919876543210"


@pytest.mark.parametrize(
    "raw",
    ["+12025550123", "+971501234567", "+442071838750", "12345", "", "+9112345", "+915876543210", "abc", "+91987654321"],
)
def test_non_indian_or_invalid_rejected(raw):
    assert pd.normalize_indian_number(raw) is None


def test_rate_limit_per_number_and_ip():
    pd._hits.clear()
    t = 1_000_000.0
    assert pd.check_and_record("+919876543210", "1.1.1.1", t) is None
    # same number again within 10 minutes -> blocked
    assert pd.check_and_record("+919876543210", "2.2.2.2", t + 60) is not None
    # after 10 minutes it is allowed again (limit is 3/day)
    assert pd.check_and_record("+919876543210", "2.2.2.2", t + 11 * 60) is None


def test_rate_limit_per_ip():
    pd._hits.clear()
    t = 2_000_000.0
    for i in range(5):
        assert pd.check_and_record(f"+9198765432{i:02d}", "9.9.9.9", t + i) is None
    assert pd.check_and_record("+919800000099", "9.9.9.9", t + 10) is not None
    assert pd.check_and_record("+919800000099", "8.8.8.8", t + 10) is None
