"""H12 audio cache: normalise, is_cacheable, cache_key (Task 0, written before the implementation)."""

from __future__ import annotations

import uuid

import pytest

from app.tts.audio_cache import cache_key, is_cacheable, normalise

TENANT = "11111111-1111-1111-1111-111111111111"
OTHER = "22222222-2222-2222-2222-222222222222"


def _key(**over):
    args = dict(tenant_id=TENANT, script_version="v1", voice="voice-a", language="hi", sample_rate=16000, text="haan ji")
    args.update(over)
    return cache_key(**args)


# ---- normalise ------------------------------------------------------------------------------------------------
def test_normalise_lowercases_and_collapses_whitespace():
    assert normalise("  Haan   JI \n") == "haan ji"


def test_normalise_is_nfc():
    decomposed = "café"  # e + combining acute
    assert normalise(decomposed) == "café"


# ---- cache_key ------------------------------------------------------------------------------------------------
def test_key_has_tenant_prefix_and_sha256_hex():
    key = _key()
    prefix = f"tts:{TENANT}:"
    assert key.startswith(prefix)
    digest = key[len(prefix):]
    assert len(digest) == 64 and all(c in "0123456789abcdef" for c in digest)


def test_trailing_space_and_case_do_not_change_key():
    assert _key(text="haan ji") == _key(text="Haan ji   ") == _key(text="  HAAN  JI")


def test_uuid_tenant_equals_string_tenant():
    assert _key(tenant_id=uuid.UUID(TENANT)) == _key()


@pytest.mark.parametrize(
    "field,value",
    [
        ("tenant_id", OTHER),
        ("script_version", "v2"),
        ("voice", "voice-b"),
        ("language", "bn"),
        ("sample_rate", 8000),
        ("text", "theek hai"),
    ],
)
def test_each_field_changes_the_key(field, value):
    assert _key(**{field: value}) != _key()


# ---- is_cacheable: refuse ---------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "text",
    [
        "Your number is 9876",  # ASCII digits
        "आपका नंबर ९८७६ है",  # Devanagari digits
        "আপনার নম্বর ৯৮৭৬",  # Bengali digits
        "ref １２",  # fullwidth digits
        "٣ rooms",  # Arabic-Indic digit
    ],
)
def test_any_digit_in_any_script_is_refused(text):
    assert is_cacheable(text) is False


@pytest.mark.parametrize(
    "text",
    [
        "The 3 BHK starts from sixty five lakh rupees",
        "It costs two crore",
        "Pay in AED",
        "price in dirham",
        "Fifty taka only",
        "Rs. fifty",
        "यह पांच लाख रुपये है",
        "एक करोड़ का है",
        "দাম পাঁচ লাখ টাকা",
        "এক কোটি",
        "cost ₹ high",
        "only $ here",
        "Rupees, please",  # trailing punctuation and capital
    ],
)
def test_amount_and_currency_words_are_refused(text):
    assert is_cacheable(text) is False


@pytest.mark.parametrize(
    "text",
    [
        "See you on Saturday",
        "Let us meet in January",
        "शनिवार को मिलते हैं",
        "जनवरी में",
        "শনিবার আসবেন",
        "জানুয়ারিতে",
    ],
)
def test_date_words_are_refused(text):
    assert is_cacheable(text) is False


@pytest.mark.parametrize("text", ["Namaste {name} ji", "Hello {{customer_name}}", "Your {amount}", "{"])
def test_placeholders_are_refused(text):
    # a lone "{" is not a complete placeholder but is still refused: doubt means live TTS
    assert is_cacheable(text) is False


def test_caller_name_flag_is_refused():
    assert is_cacheable("Namaste Ravi ji", has_caller_name=True) is False


def test_empty_text_is_refused():
    assert is_cacheable("") is False and is_cacheable("   ") is False


# ---- is_cacheable: allow ----------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "text",
    [
        "haan ji",
        "Ek minute, main check karti hoon.",  # "ek" is the Hindi word for one. It is not an amount word.
        "हाँ जी",
        "एक मिनट, मैं देखती हूँ",
        "ঠিক আছে",
        "এক মিনিট, আমি দেখছি",
        "Okay, one moment please.",
        "Thank you for calling. Goodbye.",
    ],
)
def test_plain_fixed_lines_are_cacheable(text):
    assert is_cacheable(text) is True


def test_word_inside_longer_word_does_not_trigger():
    # "taka" must not match inside "takaazaa", "aed" not inside "maeda"
    assert is_cacheable("maeda takaazaa") is True
