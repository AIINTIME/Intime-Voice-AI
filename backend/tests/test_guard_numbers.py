"""H19 price guard: number extraction. Digits in any script, amount words in English, Hindi and Bengali.
Hindi and Bengali word lists are [TO CONFIRM] with a native speaker."""

from decimal import Decimal

import pytest

from app.guard import numbers


def _values(text, harmless=()):
    return [n.value for n in numbers.extract_numbers(text, harmless)]


def test_ascii_digits_are_found():
    assert _values("The fee is 500 rupees") == [Decimal(500)]


@pytest.mark.parametrize(
    "text",
    ["The price is 20 lakh", "The price is twenty lakh", "The price is 20,00,000", "The price is ₹20,00,000", "The price is 2000000"],
)
def test_one_amount_has_one_value_however_it_is_written(text):
    assert _values(text) == [Decimal(2_000_000)]


def test_devanagari_and_bengali_digits_equal_ascii():
    assert numbers.normalize_digits("२० लाख ৫০") == "20 लाख 50"
    assert _values("कीमत २० लाख है") == [Decimal(2_000_000)]
    assert _values("দাম ২০ লাখ") == [Decimal(2_000_000)]


def test_decimal_amounts():
    assert _values("It costs 1.5 crore") == [Decimal(15_000_000)]


def test_english_number_words_compound():
    assert _values("It costs two thousand five hundred rupees") == [Decimal(2500)]
    assert _values("It costs five lakh") == [Decimal(500_000)]
    assert _values("It costs twenty five thousand") == [Decimal(25_000)]


def test_small_everyday_words_are_not_amounts():
    assert _values("One moment please, I will check that for you") == []


def test_hindi_and_bengali_amount_words():
    assert _values("कीमत बीस लाख है") == [Decimal(2_000_000)]
    assert _values("দাম বিশ লাখ") == [Decimal(2_000_000)]
    assert _values("एक करोड़ रुपये") == [Decimal(10_000_000)]


def test_a_scale_word_with_an_unknown_multiplier_is_unverifiable_not_ignored():
    found = numbers.extract_numbers("It is somewhere around zorp lakh")
    assert len(found) == 1 and found[0].value is None


def test_harmless_units_are_skipped():
    assert _values("We have a 3 BHK flat", {"bhk"}) == []
    assert _values("We have a 3 BHK flat for 20 lakh", {"bhk"}) == [Decimal(2_000_000)]
    assert _values("We have a 3 BHK flat", ()) == [Decimal(3)]


def test_times_and_dates_are_numbers_too():
    assert _values("We open at 11:30") == [Decimal(11), Decimal(30)]
    assert _values("On 18 December 2026") == [Decimal(18), Decimal(2026)]


def test_empty_text_has_no_numbers():
    assert _values("") == []
