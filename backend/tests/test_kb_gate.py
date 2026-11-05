"""KB skip gate: pure acknowledgements skip the KB search; anything else - any language, any
real question - must still search. Search is the default; these tests pin that safety."""

import pytest

from app.livekit.kb_gate import FILLERS, is_filler_turn, normalize

# (language, filler) - at least one native-script and one romanised sample for every UI language.
FILLER_CASES = [
    ("en", "Hello"), ("en", "Okay."), ("en", "yes please"), ("en", "Uh-huh"), ("en", "thank you"),
    ("hi", "हाँ"), ("hi", "हां जी"), ("hi", "ठीक है।"), ("hi", "Haan ji"), ("hi", "theek hai"),
    ("bn", "ঠিক আছে"), ("bn", "হ্যাঁ"), ("bn", "আচ্ছা"), ("bn", "ধন্যবাদ"), ("bn", "thik ache"),
    ("mr", "होय"), ("mr", "ठीक आहे"), ("mr", "barobar"),
    ("ta", "சரி"), ("ta", "ஆமா"), ("ta", "sari"),
    ("te", "అవును"), ("te", "సరే"), ("te", "avunu"),
    ("kn", "ಹೌದು"), ("kn", "ಸರಿ"), ("kn", "houdu"),
    ("ml", "ശരി"), ("ml", "അതെ"), ("ml", "athe"),
    ("gu", "હા"), ("gu", "ઠીક છે"), ("gu", "saru"),
    ("pa", "ਹਾਂ ਜੀ"), ("pa", "ਠੀਕ ਹੈ"), ("pa", "sat sri akal"),
    ("or", "ହଁ"), ("or", "ଠିକ୍ ଅଛି"), ("or", "ଆଚ୍ଛା"), ("or", "ଧନ୍ୟବାଦ"), ("or", "ନମସ୍କାର"), ("or", "ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ"), ("or", "hau"),
    ("as", "হয়"), ("as", "বাৰু"), ("as", "নহয়"), ("as", "ঠিকেই আছে"), ("as", "নমস্কাৰ"), ("as", "অলপ ৰওক"), ("as", "baru"),
    ("ur", "جی ہاں"), ("ur", "ٹھیک ہے"), ("ur", "شکریہ"),
    ("ar", "نعم"), ("ar", "شكرا"), ("ar", "تمام"),
    ("es", "sí"), ("es", "de acuerdo"), ("es", "gracias"),
    ("fr", "d'accord"), ("fr", "merci"), ("fr", "très bien"),
    ("de", "alles klar"), ("de", "danke schön"), ("de", "Moment"),
    # Mixed-language filler chains and punctuation noise.
    ("mix", "haan, okay"), ("mix", "ঠিক আছে, thanks"), ("mix", "ହଁ ହଁ"), ("mix", "हाँ... ठीक है"),
]


@pytest.mark.parametrize("lang,text", FILLER_CASES)
def test_filler_turns_skip_search(lang, text):
    assert is_filler_turn(text), f"{lang}: {text!r} should skip the KB search"


# Real questions / content turns - MUST search, in every language.
SEARCH_CASES = [
    "When should I plant potato seeds?",
    "potato price",
    "Aloo ka rate?",
    "haan, aloo ke beej kab lagayein",
    "আলুর বীজ কখন লাগাব",
    "আলুর দাম",
    "ଆଳୁ ବିହନ କେବେ ଲଗାଇବି",
    "আলু কেতিয়া ৰোবলৈ হয়",
    "okay what is the price",
    "ok but how much does it cost",
    "tell me about fertilizers",
    "yes?",           # a question mark always searches
    "ঠিক আছে?",
    "ହଁ?",
    "نعم؟",
    "¿sí?",
    "my name is Ravi",
    "five thousand",
    "ok " * 5,        # too many words
    "",
    "   ",
    "xyzzy",          # unknown word -> search (safe default)
]


@pytest.mark.parametrize("text", SEARCH_CASES)
def test_real_turns_still_search(text):
    assert not is_filler_turn(text), f"{text!r} must still search the KB"


def test_none_and_empty_search():
    assert not is_filler_turn(None)
    assert not is_filler_turn("")


def test_long_text_never_skips_even_if_all_words_are_fillers():
    assert not is_filler_turn("okay okay okay okay okay okay")
    assert not is_filler_turn("thank you thank you thank you thank you")  # > MAX_CHARS tokens


def test_normalize_strips_punctuation_danda_and_hyphens():
    assert normalize("ठीक है।") == normalize("ठीक है")
    assert normalize("Uh-huh!") == "uh huh"
    assert normalize("D’accord.") == "d'accord"
    assert normalize("  OKAY  ") == "okay"


def test_odia_and_assamese_lists_are_present():
    # The two languages the client explicitly asked to include.
    for word in ("ହଁ", "ଠିକ୍ ଅଛି", "ଆଚ୍ଛା", "ନମସ୍କାର", "ହୁଁ", "হয়", "বাৰু", "নহয়", "অলপ ৰওক", "ঠিকেই আছে"):
        assert normalize(word) in FILLERS, word


def test_all_filler_phrases_are_short():
    assert all(1 <= len(p.split()) <= 3 for p in FILLERS)
