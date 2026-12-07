"""H17 S2 and S3: acknowledgements, digit and name suppression (written before the code)."""

from __future__ import annotations

import pytest

from app.dynamics.acks import AckPolicy, classify_agent_line, contains_digit_or_digit_word
from app.dynamics.config import get_config
from app.dynamics.state import CallerState

NOW = 1000.0


def _state(**o):
    s = CallerState(endpoint_ms=600, language="hindi")
    for k, v in o.items():
        setattr(s, k, v)
    return s


def _policy():
    return AckPolicy(get_config())


# ---- S2: when an ack plays -------------------------------------------------------------------------------------------
def test_long_turn_with_nothing_blocking_gets_an_ack():
    text = "mujhe budget thoda tight hai family bhi badi hai aur timeline abhi clear nahi hai"
    assert _policy().should_ack(_state(), 9.0, "none", text, NOW) is True


def test_short_turn_gets_no_ack():
    assert _policy().should_ack(_state(), 5.0, "none", "mujhe ghar chahiye", NOW) is False


def test_exactly_the_minimum_turn_length_is_not_enough():
    assert _policy().should_ack(_state(), 6.0, "none", "budget family timeline", NOW) is False
    assert _policy().should_ack(_state(), 6.1, "none", "budget family timeline", NOW) is True


def test_second_ack_within_the_gap_is_refused():
    st = _state(last_ack_ts=NOW - 7.9)
    assert _policy().should_ack(st, 9.0, "none", "budget family timeline", NOW) is False


def test_ack_allowed_again_after_the_gap():
    st = _state(last_ack_ts=NOW - 8.0)
    assert _policy().should_ack(st, 9.0, "none", "budget family timeline", NOW) is True


def test_unknown_language_gets_no_ack():
    st = _state(language="klingon")
    assert _policy().should_ack(st, 9.0, "none", "budget family timeline", NOW) is False


def test_no_language_yet_gets_no_ack():
    st = _state(language=None)
    assert _policy().should_ack(st, 9.0, "none", "budget family timeline", NOW) is False


def test_wording_is_keyed_by_language():
    p = _policy()
    assert p.ack_text("hindi") and p.ack_text("english") and p.ack_text("bengali")
    assert p.ack_text("hindi") != p.ack_text("english")
    assert p.ack_text("klingon") is None and p.ack_text(None) is None


# ---- S3: digits, spoken digit words, names, slots --------------------------------------------------------------------
@pytest.mark.parametrize(
    "text",
    [
        "9 8 7 6 5 4 3 2 1 0",
        "my number is 9876543210",
        "nau aath saat chhe paanch",  # Hindi, Roman
        "ek do teen char",
        "नौ आठ सात छह",  # Hindi, Devanagari
        "९८७६५",  # Devanagari numerals
        "noy aat sat choy",  # Bengali, Roman
        "নয় আট সাত ছয়",  # Bengali script
        "৯৮৭৬৫",  # Bengali numerals
        "nine eight seven six",
        "double nine triple eight",
        "Nine, eight, seven.",
    ],
)
def test_digits_and_spoken_digit_words_are_detected(text):
    assert contains_digit_or_digit_word(text) is True


@pytest.mark.parametrize("text", ["mujhe ghar chahiye new town mein", "budget family timeline", "আমার বাজেট কম", "हाँ ठीक है"])
def test_plain_speech_has_no_digits(text):
    assert contains_digit_or_digit_word(text) is False


@pytest.mark.parametrize(
    "text",
    ["nau aath saat", "९८७", "৯৮৭", "my number is 98765 and I live in Salt Lake and also my family is large and budget small"],
)
def test_caller_giving_digits_gets_no_ack_even_on_a_long_turn(text):
    assert _policy().should_ack(_state(), 12.0, "none", text, NOW) is False


@pytest.mark.parametrize("kind", ["name", "number", "slot", "confirmation", "compliance", "price"])
def test_no_ack_after_these_kinds_of_agent_line(kind):
    assert _policy().should_ack(_state(), 12.0, kind, "budget family timeline", NOW) is False


def test_do_ya_teen_bhk_suppresses_the_ack_on_the_safe_side():
    assert _policy().should_ack(_state(), 9.0, "none", "mujhe do ya teen BHK chahiye", NOW) is False


# ---- classify_agent_line -----------------------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "text,kind",
    [
        ("Could you tell me your name?", "name"),
        ("आपका नाम क्या है?", "name"),
        ("আপনার নাম কী?", "name"),
        ("What is your phone number?", "number"),
        ("आपका मोबाइल नंबर क्या है", "number"),
        ("আপনার ফোন নম্বর কত?", "number"),
        ("Which date works for you?", "slot"),
        ("What time suits you", "slot"),
        ("Is that correct?", "confirmation"),
        ("Shall I confirm the booking for Saturday?", "confirmation"),
        ("This call is recorded for quality purposes.", "compliance"),
        ("The 3 BHK starts from sixty five lakh rupees", "price"),
        ("Tell me about your family.", "none"),
        ("", "none"),
    ],
)
def test_agent_line_classification(text, kind):
    assert classify_agent_line(text) == kind
