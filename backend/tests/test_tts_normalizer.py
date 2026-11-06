"""TTS normalizer (PRD §3.44): numbers, currency, abbreviations, URLs, markdown/emoji -> speakable
text, per language; plain words untouched; numbers split across streamed chunks; unsupported
languages read digit by digit; any exception returns the original text."""

import asyncio
from unittest.mock import patch

import pytest

from app.livekit import tts_normalizer as tn


def n(text, lang=None):
    return tn.normalize_text(text, lang)


# ---------- Hindi (romanized and Devanagari) ----------

def test_spec_example_romanized_hindi_amount():
    assert n("fee ₹1,35,000 hai", "hindi") == "fee ek lakh paintees hazaar rupaye hai"


def test_devanagari_hindi_amount_follows_the_script():
    assert n("फीस ₹1,35,000 है", "hindi") == "फीस एक लाख पैंतीस हज़ार रुपये है"


def test_hindi_numbers_table_samples():
    assert tn.number_words(0, "hindi_roman") == "shunya"
    assert tn.number_words(99, "hindi_roman") == "ninyaanave"
    assert tn.number_words(100, "hindi_roman") == "ek sau"
    assert tn.number_words(1000, "hindi") == "एक हज़ार"
    assert tn.number_words(250, "hindi_roman") == "do sau pachaas"
    assert tn.number_words(10_000_000, "hindi_roman") == "ek crore"
    assert tn.number_words(2_50_00_000, "hindi_roman") == "do crore pachaas lakh"
    assert tn.number_words(100_00_00_000, "hindi_roman") == "ek sau crore"


def test_hindi_tables_are_complete_and_unique_enough():
    assert len(tn._HI_DEV) == 100 and len(tn._HI_ROM) == 100
    assert len(set(tn._HI_DEV)) == 100


def test_hindi_year_and_date():
    assert "do hazaar chhabbees" in n("sal 2026 mein", "hindi")
    assert "unnees sau ninyaanave" in n("sal 1999 mein", "hindi")
    assert n("on 15/06/2026", "hindi") == "on pandrah joon do hazaar chhabbees"


# ---------- English ----------

def test_english_indian_grouping_and_currency():
    assert n("The fee is ₹1,35,000 per year.", "english") == "The fee is one lakh thirty five thousand rupees per year."


def test_english_percent_decimal_year_ordinal_range():
    assert n("12.5% growth", "english") == "twelve point five percent growth"
    assert n("in 2026", "english") == "in twenty twenty six"
    assert n("the 1st of June", "english") == "the first of June"
    assert n("5-10 lakh", "english") == "five to ten lakh"


def test_phone_numbers_become_digit_groups():
    assert n("Call 9876543210 now") == "Call nine eight seven six five, four three two one zero now"
    assert n("+91 98765 43210") == "plus nine one, nine eight seven six five, four three two one zero"


def test_pin_code_is_read_digit_by_digit():
    assert n("PIN 721657") == "PIN seven two one six five seven"


def test_urls_and_emails_are_speakable():
    assert n("Visit hithaldia.ac.in today") == "Visit hithaldia dot ac dot in today"
    assert n("mail admissions@hithaldia.ac.in") == "mail admissions at hithaldia dot ac dot in"
    assert n("see https://www.hithaldia.ac.in/apply") == "see www dot hithaldia dot ac dot in slash apply"


def test_dictionary_short_forms():
    assert n("B.Tech in CSE and ECE, then M.Tech") == "B tech in C S E and E C E, then M tech"
    assert n("Dr. Roy teaches MBA") == "Doctor Roy teaches M B A"


def test_markdown_and_emoji_are_stripped():
    assert n("**Important:** 🙂 apply now") == "Important: apply now"
    assert n("- first\n- second") == "first\nsecond"
    assert n("[Apply here](https://x.in/a)") == "Apply here"


def test_plain_words_are_unchanged():
    for text in ("Hello world, plain words only.", "ঠিক আছে, ধন্যবাদ", "नमस्ते, आप कैसे हैं?", ""):
        assert n(text, "english") == text


# ---------- other languages ----------

def test_bengali_uses_num2words_with_the_taka_word():
    assert n("ফি ₹1,35,000", "bengali") == "ফি এক লাখ পঁইত্রিশ হাজার টাকা"


def test_european_languages_use_num2words():
    assert n("la tarifa es ₹5000", "spanish") == "la tarifa es cinco mil rupias"


@pytest.mark.parametrize(
    "text,lang,expected_digits",
    [
        ("ଫି ₹1,35,000 ଅଟେ", "odia", "ଏକ ତିନି ପାଞ୍ଚ ଶୂନ୍ୟ ଶୂନ୍ୟ ଶୂନ୍ୟ"),
        ("ফি ₹50000", "assamese", "পাঁচ শূন্য শূন্য শূন্য শূন্য"),
        ("கட்டணம் ₹5000", "tamil", "ஐந்து பூஜ்யம் பூஜ்யம் பூஜ்யம்"),
        ("ఫీజు ₹5000", "telugu", "ఐదు సున్న సున్న సున్న"),
        ("ಶುಲ್ಕ ₹5000", "kannada", "ಐದು ಸೊನ್ನೆ ಸೊನ್ನೆ ಸೊನ್ನೆ"),
        ("फी ₹5000", "marathi", "पाच शून्य शून्य शून्य"),
        ("ફી ₹5000", "gujarati", "પાંચ શૂન્ય શૂન્ય શૂન્ય"),
        ("ਫੀਸ ₹5000", "punjabi", "ਪੰਜ ਸਿਫ਼ਰ ਸਿਫ਼ਰ ਸਿਫ਼ਰ"),
        ("فیس ₹5000", "urdu", "پانچ صفر صفر صفر"),
        ("ഫീസ് ₹5000", "malayalam", "അഞ്ച് പൂജ്യം പൂജ്യം പൂജ്യം"),
    ],
)
def test_languages_without_trustworthy_number_words_read_digit_by_digit(text, lang, expected_digits):
    out = n(text, lang)
    assert expected_digits in out
    assert not any(ch.isdigit() for ch in out), "raw digits must never be passed through"


def test_kannada_and_telugu_do_not_use_the_buggy_num2words_output():
    assert tn.number_words(135000, "kannada") is None
    assert tn.number_words(135000, "telugu") is None


def test_native_digits_are_converted_first():
    assert n("फीस ₹१,३५,०००", "hindi") == "फीस एक लाख पैंतीस हज़ार रुपये"


def test_no_raw_grouped_number_ever_survives():
    for lang in ("hindi", "bengali", "odia", "tamil", "english", "spanish", "french", "german", "arabic", "urdu"):
        out = n("amount 1,35,000 and 12,345 and 7", lang)
        assert not any(ch.isdigit() for ch in out), (lang, out)


# ---------- fail open ----------

def test_exception_returns_the_original_text():
    with patch.object(tn, "_normalize", side_effect=RuntimeError("boom")):
        assert tn.normalize_text("fee ₹5,000", "hindi") == "fee ₹5,000"


def test_missing_num2words_falls_back_to_digits():
    with patch.object(tn, "_num2words", return_value=None):
        assert n("fee ₹5000", "english") == "fee five zero zero zero rupees"


# ---------- streaming transform ----------

async def _run(chunks, language=None):
    async def gen():
        for c in chunks:
            yield c

    out = []
    async for piece in tn.make_tts_transform(language)(gen()):
        out.append(piece)
    return "".join(out), out


def test_number_split_across_chunks_is_normalized_whole():
    text, _ = asyncio.run(_run(["The fee is ₹1,", "35,0", "00 per ", "year."], "hindi"))
    assert text == "The fee is ek lakh paintees hazaar rupaye per year."


def test_currency_symbol_separated_by_a_space_still_joins_the_number():
    text, _ = asyncio.run(_run(["fee ₹ ", "1,35,000", " only"], "english"))
    assert text == "fee one lakh thirty five thousand rupees only"


def test_date_across_chunks():
    text, _ = asyncio.run(_run(["on 15", "/06/20", "26 we start"], "english"))
    assert text == "on fifteen June twenty twenty six we start"


def test_plain_text_is_not_held_back_beyond_one_word():
    _text, pieces = asyncio.run(_run(["Hello ", "there ", "my friend "], "english"))
    assert pieces[0] == "Hello "          # first complete word comes out immediately
    assert "".join(pieces) == "Hello there my friend "


def test_bare_amount_inherits_the_script_of_the_sentence():
    text, _ = asyncio.run(_run(["फीस ", "₹1,35,000", " है"], "hindi"))
    assert text == "फीस एक लाख पैंतीस हज़ार रुपये है"


def test_stream_fails_open_per_chunk():
    with patch.object(tn, "_normalize", side_effect=RuntimeError("boom")):
        text, _ = asyncio.run(_run(["fee ₹5,000 ", "only"], "hindi"))
    assert text == "fee ₹5,000 only"


# ---------- transcript untouched ----------

def test_normalizer_is_a_pure_function_of_text_and_leaves_the_input_alone():
    original = "The fee is ₹1,35,000"
    n(original, "hindi")
    assert original == "The fee is ₹1,35,000"


def test_session_wires_the_normalizer_for_tts_only():
    agent_session = pytest.importorskip("app.livekit.agent_session", reason="requires livekit-agents + plugins")
    from types import SimpleNamespace
    from unittest.mock import MagicMock

    row = SimpleNamespace(
        primary_language="Hindi", languages=[], stt_language=None, turn_detection_model="none",
        endpointing_mode="fixed", endpointing_min_ms=400, endpointing_max_ms=1000, wait_for_more_input=False,
        adaptive_interruption=False, interruption_min_duration_sec=0.5, interruption_min_words=1,
    )
    captured = {}

    def fake_session(**kwargs):
        captured.update(kwargs)
        return MagicMock()

    with patch.object(agent_session.agents, "AgentSession", side_effect=fake_session), \
         patch.object(agent_session, "_resolve_turn_detection", return_value=None), \
         patch.object(agent_session, "_resolve_endpointing", return_value=None):
        agent_session.build_session(row, MagicMock())
    transforms = captured["tts_text_transforms"]
    assert transforms[:2] == ["filter_markdown", "filter_emoji"] and callable(transforms[2])

    captured.clear()
    with patch.object(agent_session.settings, "tts_normalize_enabled", False), \
         patch.object(agent_session.agents, "AgentSession", side_effect=fake_session), \
         patch.object(agent_session, "_resolve_turn_detection", return_value=None), \
         patch.object(agent_session, "_resolve_endpointing", return_value=None):
        agent_session.build_session(row, MagicMock())
    assert "tts_text_transforms" not in captured  # disabled -> LiveKit's own default list stays
