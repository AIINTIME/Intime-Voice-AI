"""Makes text speakable BEFORE it reaches the text-to-speech engine (PRD §3.44).

Applied to TTS input only (as an `AgentSession(tts_text_transforms=[...])` entry, verified in
livekit-agents 1.8.2 `generation._tts_inference_task`); the chat history and stored transcript keep
the AI's original text. Also used by the voice-preview path and the greeting pre-synthesis.

What it does: currency and numbers -> words (Indian lakh/crore grouping), phone numbers and long
digit runs -> digit groups, years/dates/percentages, URLs and e-mails, short forms from the editable
`tts_dictionary.json`, leftover markdown and emoji.

Number words, per language (checked against num2words 0.5.14, not assumed):
  * English: num2words `en_IN` (lakh/crore).   * Hindi: own tables, Devanagari AND romanized.
  * Bengali, Arabic, Spanish, French, German: num2words.
  * Kannada, Telugu: num2words output is wrong (e.g. Kannada 135000 -> "ಒಂದು ಒಂದು ಲಕ್ಷ ...") -> NOT used.
  * Marathi, Tamil, Malayalam, Gujarati, Punjabi, Odia, Assamese, Urdu, Kannada, Telugu: digit-by-digit
    in that language (own 0-9 tables). Raw grouped numbers are never passed through.
Number words follow the surrounding script (Devanagari vs romanized etc.).

FAILS OPEN: any exception returns the original text. The digit words / number words below were
written without a native-speaker review; have one person per language read them.
"""

from __future__ import annotations

import functools
import json
import logging
import re
import unicodedata
from collections.abc import AsyncIterable, AsyncIterator, Callable
from pathlib import Path

logger = logging.getLogger("tts_normalizer")

DICTIONARY_PATH = Path(__file__).with_name("tts_dictionary.json")

# ---------------------------------------------------------------------------------------------
# Digit words (0-9) per language: the fallback for any language without trustworthy number words.
# ---------------------------------------------------------------------------------------------
_DIGITS: dict[str, tuple[str, ...]] = {
    "english": ("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"),
    "hindi": ("शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ"),
    "hindi_roman": ("shunya", "ek", "do", "teen", "chaar", "paanch", "chhah", "saat", "aath", "nau"),
    "bengali": ("শূন্য", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়"),
    "marathi": ("शून्य", "एक", "दोन", "तीन", "चार", "पाच", "सहा", "सात", "आठ", "नऊ"),
    "tamil": ("பூஜ்யம்", "ஒன்று", "இரண்டு", "மூன்று", "நான்கு", "ஐந்து", "ஆறு", "ஏழு", "எட்டு", "ஒன்பது"),
    "telugu": ("సున్న", "ఒకటి", "రెండు", "మూడు", "నాలుగు", "ఐదు", "ఆరు", "ఏడు", "ఎనిమిది", "తొమ్మిది"),
    "kannada": ("ಸೊನ್ನೆ", "ಒಂದು", "ಎರಡು", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು", "ಆರು", "ಏಳು", "ಎಂಟು", "ಒಂಬತ್ತು"),
    "malayalam": ("പൂജ്യം", "ഒന്ന്", "രണ്ട്", "മൂന്ന്", "നാല്", "അഞ്ച്", "ആറ്", "ഏഴ്", "എട്ട്", "ഒമ്പത്"),
    "gujarati": ("શૂન્ય", "એક", "બે", "ત્રણ", "ચાર", "પાંચ", "છ", "સાત", "આઠ", "નવ"),
    "punjabi": ("ਸਿਫ਼ਰ", "ਇੱਕ", "ਦੋ", "ਤਿੰਨ", "ਚਾਰ", "ਪੰਜ", "ਛੇ", "ਸੱਤ", "ਅੱਠ", "ਨੌਂ"),
    "odia": ("ଶୂନ୍ୟ", "ଏକ", "ଦୁଇ", "ତିନି", "ଚାରି", "ପାଞ୍ଚ", "ଛଅ", "ସାତ", "ଆଠ", "ନଅ"),
    "assamese": ("শূন্য", "এক", "দুই", "তিনি", "চাৰি", "পাঁচ", "ছয়", "সাত", "আঠ", "ন"),
    "urdu": ("صفر", "ایک", "دو", "تین", "چار", "پانچ", "چھ", "سات", "آٹھ", "نو"),
    "arabic": ("صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة"),
    "spanish": ("cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"),
    "french": ("zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"),
    "german": ("null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"),
}

# ---------------------------------------------------------------------------------------------
# Hindi 0-99 (Hindi numbers are irregular, so a full table), Devanagari and romanized.
# ---------------------------------------------------------------------------------------------
_HI_DEV = (
    "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस "
    "बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस "
    "छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौंतालीस पैंतालीस छियालीस सैंतालीस अड़तालीस "
    "उनचास पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरेसठ चौंसठ "
    "पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर "
    "उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे "
    "तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे"
).split()
_HI_ROM = (
    "shunya ek do teen chaar paanch chhah saat aath nau das gyaarah baarah terah chaudah pandrah solah "
    "satrah atthaarah unnees bees ikkees baaees teyees chaubees pachchees chhabbees sattaaees atthaaees "
    "unatees tees ikatees battees taintees chauntees paintees chhattees saintees adatees unataalees chaalees "
    "iktaalees beyaalees taintaalees chauwaalees paintaalees chhiyaalees saintaalees adtaalees unchaas "
    "pachaas ikyaavan baavan tirepan chauvan pachpan chhappan sattaavan atthaavan unsath saath iksath "
    "baasath tirsath chaunsath painsath chhiyaasath sadsath adsath unhattar sattar ikahattar bahattar "
    "tihattar chauhattar pachahattar chhihattar satahattar athahattar unyaasi assi ikyaasi bayaasi tiraasi "
    "chauraasi pachaasi chhiyaasi sattaasi atthaasi navaasi nabbe ikyaanave baanave tiraanave chauraanave "
    "pachaanave chhiyaanave sattaanave atthaanave ninyaanave"
).split()
assert len(_HI_DEV) == 100 and len(_HI_ROM) == 100, (len(_HI_DEV), len(_HI_ROM))
_HI_SCALES = {
    False: ("सौ", "हज़ार", "लाख", "करोड़"),
    True: ("sau", "hazaar", "lakh", "crore"),
}


def _hindi_words(n: int, roman: bool) -> str:
    w = _HI_ROM if roman else _HI_DEV
    sau, hazaar, lakh, crore = _HI_SCALES[roman]
    if n == 0:
        return w[0]
    parts: list[str] = []
    c, n = divmod(n, 10**7)
    if c:
        parts.append(f"{_hindi_words(c, roman)} {crore}")
    l, n = divmod(n, 10**5)
    if l:
        parts.append(f"{w[l]} {lakh}")
    t, n = divmod(n, 1000)
    if t:
        parts.append(f"{w[t]} {hazaar}")
    h, n = divmod(n, 100)
    if h:
        parts.append(f"{w[h]} {sau}")
    if n:
        parts.append(w[n])
    return " ".join(parts)


# num2words language codes we trust (see module docstring); everything else -> digit-by-digit.
_N2W_CODE = {"english": "en_IN", "bengali": "bn", "arabic": "ar", "spanish": "es", "french": "fr", "german": "de"}

_CURRENCY_WORD = {
    "english": "rupees", "hindi": "रुपये", "hindi_roman": "rupaye", "bengali": "টাকা", "marathi": "रुपये",
    "tamil": "ரூபாய்", "telugu": "రూపాయలు", "kannada": "ರೂಪಾಯಿ", "malayalam": "രൂപ", "gujarati": "રૂપિયા",
    "punjabi": "ਰੁਪਏ", "odia": "ଟଙ୍କା", "assamese": "টকা", "urdu": "روپے", "arabic": "روبية",
    "spanish": "rupias", "french": "roupies", "german": "Rupien",
}
_DOLLAR_WORD = {"english": "dollars", "hindi": "डॉलर", "hindi_roman": "dollar"}
_PERCENT_WORD = {
    "english": "percent", "hindi": "प्रतिशत", "hindi_roman": "pratishat", "bengali": "শতাংশ", "urdu": "فیصد",
    "arabic": "بالمئة", "spanish": "por ciento", "french": "pour cent", "german": "Prozent",
}
_POINT_WORD = {"english": "point", "hindi": "दशमलव", "hindi_roman": "dashmalav", "bengali": "দশমিক"}
_PAISE_WORD = {"english": "paise", "hindi": "पैसे", "hindi_roman": "paise"}
_PLUS_WORD = {"english": "plus", "hindi": "प्लस", "hindi_roman": "plus"}
_TO_WORD = {"english": "to", "hindi": "से", "hindi_roman": "se"}
_DOT_WORD = {"hindi": "डॉट", "bengali": "ডট"}
_AT_WORD = {"hindi": "एट", "bengali": "অ্যাট"}

_MONTHS_EN = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
              "October", "November", "December")
_MONTHS_HI = ("जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर",
              "नवंबर", "दिसंबर")
_MONTHS_HI_ROM = ("janavari", "pharavari", "march", "april", "mai", "joon", "julai", "agast", "sitambar",
                  "october", "navambar", "disambar")

# ---------------------------------------------------------------------------------------------
# Script / language selection
# ---------------------------------------------------------------------------------------------
_SCRIPT_RANGES = (
    ("devanagari", 0x0900, 0x097F), ("bengali", 0x0980, 0x09FF), ("gurmukhi", 0x0A00, 0x0A7F),
    ("gujarati", 0x0A80, 0x0AFF), ("oriya", 0x0B00, 0x0B7F), ("tamil", 0x0B80, 0x0BFF),
    ("telugu", 0x0C00, 0x0C7F), ("kannada", 0x0C80, 0x0CFF), ("malayalam", 0x0D00, 0x0D7F),
    ("arabic", 0x0600, 0x06FF), ("arabic", 0x0750, 0x077F), ("arabic", 0xFB50, 0xFDFF), ("arabic", 0xFE70, 0xFEFF),
)


def detect_script(text: str) -> str | None:
    """The dominant non-Latin script among the letters of `text`, 'latin' if only Latin letters,
    None when there are no letters at all."""
    counts: dict[str, int] = {}
    for ch in text:
        if not ch.isalpha():
            continue
        cp = ord(ch)
        script = "latin"
        for name, lo, hi in _SCRIPT_RANGES:
            if lo <= cp <= hi:
                script = name
                break
        counts[script] = counts.get(script, 0) + 1
    if not counts:
        return None
    non_latin = {k: v for k, v in counts.items() if k != "latin"}
    if non_latin:
        return max(non_latin, key=non_latin.get)
    return "latin"


def _pick_language(script: str | None, hint: str | None) -> str:
    """The language key whose number words / digit words to speak for this text."""
    hint = hint if hint in _DIGITS or hint in ("hindi",) else None
    script = script or "latin"
    if script == "devanagari":
        return "marathi" if hint == "marathi" else "hindi"
    if script == "bengali":
        return "assamese" if hint == "assamese" else "bengali"
    if script == "gurmukhi":
        return "punjabi"
    if script == "arabic":
        return "arabic" if hint == "arabic" else "urdu"
    if script in ("gujarati", "tamil", "telugu", "kannada", "malayalam"):
        return script
    if script == "oriya":
        return "odia"
    # Latin letters (or none): follow the agent's language.
    if hint in ("hindi", "urdu"):
        return "hindi_roman"
    if hint in ("spanish", "french", "german"):
        return hint
    return "english"


def _digit_words(digits: str, lang: str) -> str:
    table = _DIGITS.get(lang) or _DIGITS["english"]
    return " ".join(table[int(c)] for c in digits if c.isdigit())


@functools.lru_cache(maxsize=1)
def _num2words():
    try:
        from num2words import num2words

        return num2words
    except Exception:  # not installed -> every language falls back to digits
        logger.warning("num2words unavailable — numbers will be read digit by digit")
        return None


def number_words(n: int, lang: str) -> str | None:
    """Full number words, or None when this language has no trustworthy implementation."""
    if n < 0 or n >= 10**12:
        return None
    if lang in ("hindi", "hindi_roman"):
        return _hindi_words(n, roman=lang == "hindi_roman")
    code = _N2W_CODE.get(lang)
    fn = _num2words() if code else None
    if fn is None:
        return None
    try:
        return fn(n, lang=code).replace(",", "").replace("-", " ")
    except Exception:
        return None


def _say_int(digits: str, lang: str) -> str:
    """An integer given as ASCII digits, spoken as words, else digit by digit."""
    if len(digits) > 1 and digits.startswith("0"):
        return _digit_words(digits, lang)
    words = number_words(int(digits), lang)
    return words if words is not None else _digit_words(digits, lang)


def _say_decimal(whole: str, frac: str, lang: str) -> str:
    point = _POINT_WORD.get(lang, _POINT_WORD["english"])
    return f"{_say_int(whole, lang)} {point} {_digit_words(frac, lang)}"


def _say_year(year: int, lang: str) -> str:
    if lang == "english":
        fn = _num2words()
        if fn:
            try:
                return fn(year, lang="en", to="year").replace(",", "").replace("-", " ")
            except Exception:
                pass
    if lang in ("hindi", "hindi_roman"):
        roman = lang == "hindi_roman"
        w = _HI_ROM if roman else _HI_DEV
        sau, hazaar = _HI_SCALES[roman][0], _HI_SCALES[roman][1]
        hi, lo = divmod(year, 100)
        head = f"{w[hi]} {sau}" if year < 2000 else f"{w[2]} {hazaar}"  # 1999 -> "unnees sau ...", 2026 -> "do hazaar ..."
        return head + (f" {w[lo]}" if lo else "")
    return _say_int(str(year), lang)


def _group_digits(digits: str, lang: str, first: int | None = None) -> str:
    """Digit-by-digit with short pauses: groups of 5 for a 10-digit phone number, else 3-4."""
    if first is None:
        first = 5 if len(digits) == 10 else (4 if len(digits) % 4 == 0 else 3)
    groups = [digits[i : i + first] for i in range(0, len(digits), first)]
    return ", ".join(_digit_words(g, lang) for g in groups)


# ---------------------------------------------------------------------------------------------
# Patterns
# ---------------------------------------------------------------------------------------------
_EMOJI_RE = re.compile("[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF️‍]")
_NUM = r"(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?"
_CURRENCY_RE = re.compile(
    rf"(?P<cur>₹|(?<![A-Za-z])Rs\.?|(?<![A-Za-z])INR|(?<![A-Za-z])USD|\$)\s*(?P<num>{_NUM})(?:\s*/-)?",
    re.IGNORECASE,
)
_PHONE_RE = re.compile(r"(?<![\w.])(?P<cc>\+91[\s-]?)?(?P<d>[6-9]\d{4}[\s-]?\d{5})(?![\w.]\d)(?!\d)")
_LONG_DIGITS_RE = re.compile(r"(?<![\w.,])\d{7,}(?![\w])")
_DATE_NUM_RE = re.compile(r"(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)")
_PERCENT_RE = re.compile(rf"(?P<num>{_NUM})\s*%")
_ORDINAL_RE = re.compile(r"(?<![\w.])(\d+)(st|nd|rd|th)\b", re.IGNORECASE)
_RANGE_RE = re.compile(r"(?<![\w.,])(\d{1,4})\s*[-–]\s*(\d{1,4})(?![\w,.]\d)(?![\w])")
_NUMBER_RE = re.compile(rf"(?<![\w.])(?P<num>{_NUM})(?![\w])")
_URL_RE = re.compile(r"(?:https?://|www\.)[^\s<>()\[\]]+", re.IGNORECASE)
_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_DOMAIN_RE = re.compile(
    r"(?<![\w@./-])(?:[a-z0-9-]+\.)+(?:com|in|org|net|edu|co|ac|gov|io|ai|info|me|us|uk)(?:/[^\s]*)?(?![\w@])",
    re.IGNORECASE,
)
_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\((?:[^)]+)\)")


@functools.lru_cache(maxsize=1)
def _load_dictionary() -> tuple[tuple[re.Pattern, str], ...]:
    try:
        data = json.loads(DICTIONARY_PATH.read_text(encoding="utf-8"))
        entries = {k: v for k, v in (data.get("abbreviations") or {}).items() if isinstance(v, str)}
    except Exception:
        logger.exception("TTS_DICTIONARY_LOAD_FAILED — abbreviations will be left as written")
        return ()
    compiled = []
    for key in sorted(entries, key=len, reverse=True):
        compiled.append((re.compile(rf"(?<![\w.]){re.escape(key)}(?![\w])"), entries[key]))
    return tuple(compiled)


def dictionary_fingerprint() -> str:
    """Changes whenever the dictionary changes — part of the greeting-audio cache key."""
    import hashlib

    try:
        return hashlib.sha256(DICTIONARY_PATH.read_bytes()).hexdigest()[:12]
    except Exception:
        return "nodict"


def _ascii_digits(text: str) -> str:
    """Devanagari/Bengali/Arabic-Indic digits -> ASCII, so one set of patterns handles all."""
    return "".join(str(unicodedata.digit(ch)) if ch.isdigit() and not ch.isascii() else ch for ch in text)


def _spoken_url(url: str, lang: str) -> str:
    url = re.sub(r"^https?://", "", url, flags=re.IGNORECASE)
    url = url.rstrip("/.,;")
    dot = _DOT_WORD.get(lang, "dot")
    out: list[str] = []
    for ch in url:
        if ch == ".":
            out.append(f" {dot} ")
        elif ch == "/":
            out.append(" slash ")
        elif ch == "-":
            out.append(" dash ")
        elif ch == "_":
            out.append(" underscore ")
        elif ch == "@":
            out.append(f" {_AT_WORD.get(lang, 'at')} ")
        elif ch in "?=&#":
            out.append(" ")
        else:
            out.append(ch)
    return re.sub(r"\s+", " ", "".join(out)).strip()


def normalize_text(text: str, language: str | None = None, script_hint: str | None = None) -> str:
    """Speakable version of `text`. `language` is the agent's language key
    (app/livekit/thinking_phrases.resolve_language); `script_hint` carries the script of earlier
    chunks of the same sentence when this chunk has no letters of its own (e.g. a bare "₹1,35,000").
    Never raises: on any error the original text is returned."""
    if not text:
        return text
    try:
        return _normalize(text, language, script_hint)
    except Exception:
        logger.exception("TTS_NORMALIZE_FAILED — speaking the original text")
        return text


def _normalize(text: str, language: str | None, script_hint: str | None) -> str:
    s = _ascii_digits(text)
    script = detect_script(s) or script_hint
    lang = _pick_language(script, language)

    # --- markdown / emoji leftovers (the built-in filters run first in the live path)
    s = _MD_LINK_RE.sub(r"\1", s)
    s = re.sub(r"(\*\*|__|`+|~~)", "", s)
    s = re.sub(r"(?m)^\s{0,3}(?:#{1,6}\s+|>\s+|[-*•]\s+)", "", s)
    s = _EMOJI_RE.sub("", s)

    # --- short forms from the editable dictionary (before URL/number rules)
    for pattern, spoken in _load_dictionary():
        s = pattern.sub(spoken, s)

    # --- urls / emails / bare domains
    s = _EMAIL_RE.sub(lambda m: _spoken_url(m.group(0), lang), s)
    s = _URL_RE.sub(lambda m: _spoken_url(m.group(0), lang), s)
    s = _DOMAIN_RE.sub(lambda m: _spoken_url(m.group(0), lang), s)

    # --- numeric dates dd/mm/yyyy
    def _date(m: re.Match) -> str:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if not (1 <= d <= 31 and 1 <= mo <= 12):
            return m.group(0)
        months = {"english": _MONTHS_EN, "hindi": _MONTHS_HI, "hindi_roman": _MONTHS_HI_ROM}.get(lang)
        if months is None:
            return " ".join(_digit_words(p, lang) for p in (m.group(1), m.group(2), m.group(3)))
        return f"{_say_int(str(d), lang)} {months[mo - 1]} {_say_year(y, lang)}"

    s = _DATE_NUM_RE.sub(_date, s)

    # --- phone numbers and long digit runs: digit groups
    def _phone(m: re.Match) -> str:
        digits = re.sub(r"\D", "", m.group("d"))
        prefix = ""
        if m.group("cc"):
            prefix = f"{_PLUS_WORD.get(lang, 'plus')} {_digit_words('91', lang)}, "
        return prefix + _group_digits(digits, lang)

    s = _PHONE_RE.sub(_phone, s)
    s = _LONG_DIGITS_RE.sub(lambda m: _group_digits(m.group(0), lang), s)

    # --- currency amounts
    def _currency(m: re.Match) -> str:
        cur = m.group("cur").lower()
        raw = m.group("num").replace(",", "")
        whole, _, frac = raw.partition(".")
        word = (_DOLLAR_WORD if cur in ("$", "usd") else _CURRENCY_WORD).get(lang)
        if word is None:
            word = _DOLLAR_WORD["english"] if cur in ("$", "usd") else _CURRENCY_WORD["english"]
        spoken = _say_int(whole, lang)
        out = f"{spoken} {word}"
        if frac and int(frac) != 0:
            paise_word = _PAISE_WORD.get(lang)
            if paise_word and len(frac) <= 2:
                out += f" {_say_int(frac.ljust(2, '0'), lang)} {paise_word}"
            else:
                out = f"{_say_decimal(whole, frac, lang)} {word}"
        return out

    s = _CURRENCY_RE.sub(_currency, s)

    # --- percentages
    def _percent(m: re.Match) -> str:
        raw = m.group("num").replace(",", "")
        whole, _, frac = raw.partition(".")
        spoken = _say_decimal(whole, frac, lang) if frac else _say_int(whole, lang)
        return f"{spoken} {_PERCENT_WORD.get(lang, _PERCENT_WORD['english'])}"

    s = _PERCENT_RE.sub(_percent, s)

    # --- English ordinals (1st, 2nd, 12th)
    def _ordinal(m: re.Match) -> str:
        fn = _num2words()
        if lang == "english" and fn:
            try:
                return fn(int(m.group(1)), lang="en", to="ordinal").replace(",", "").replace("-", " ")
            except Exception:
                pass
        return m.group(0)

    s = _ORDINAL_RE.sub(_ordinal, s)

    # --- ranges like 5-10
    s = _RANGE_RE.sub(
        lambda m: f"{_say_int(m.group(1), lang)} {_TO_WORD.get(lang, 'to')} {_say_int(m.group(2), lang)}", s
    )

    # --- remaining numbers (years, amounts, plain integers/decimals)
    def _number(m: re.Match) -> str:
        raw = m.group("num")
        has_commas = "," in raw
        clean = raw.replace(",", "")
        whole, _, frac = clean.partition(".")
        if frac:
            return _say_decimal(whole, frac, lang)
        if not has_commas and len(whole) == 4 and 1900 <= int(whole) <= 2099:
            return _say_year(int(whole), lang)
        if not has_commas and len(whole) == 6:  # PIN-code-like: digit by digit is the safe reading
            return _digit_words(whole, lang)
        return _say_int(whole, lang)

    s = _NUMBER_RE.sub(_number, s)
    return re.sub(r"[ \t]{2,}", " ", s)


# ---------------------------------------------------------------------------------------------
# Streaming transform for AgentSession(tts_text_transforms=[...])
# ---------------------------------------------------------------------------------------------
_STICKY_TOKEN_RE = re.compile(
    r"(\d|^[₹$]|^(?:Rs\.?|INR|USD|rs\.?)$|@|://|^www\.|^(?:January|February|March|April|May|June|July|August|"
    r"September|October|November|December)$|\w\.\w)",
    re.IGNORECASE,
)


def _split_safe(buffer: str) -> tuple[str, str]:
    """(safe, held): `safe` can be normalized now; `held` is a trailing token (or run of tokens)
    that might be the start/middle of a number, amount, date, URL or e-mail, kept until the next
    word arrives. A complete plain trailing word is emitted at once; an incomplete trailing token
    (no whitespace after it yet) is held for one chunk."""
    tokens = list(re.finditer(r"\S+", buffer))
    if not tokens:
        return buffer, ""
    last = tokens[-1]
    if buffer[-1].isspace() and not _STICKY_TOKEN_RE.search(last.group(0)):
        return buffer, ""
    i = len(tokens) - 1
    cut = last.start()
    while i > 0 and _STICKY_TOKEN_RE.search(tokens[i - 1].group(0)):
        cut = tokens[i - 1].start()
        i -= 1
    return buffer[:cut], buffer[cut:]


def make_tts_transform(language: str | None) -> Callable[[AsyncIterable[str]], AsyncIterator[str]]:
    """A `tts_text_transforms` entry bound to the agent's language. Buffers only a numeric-looking
    tail (and one trailing word), so a number split across LLM chunks is normalized whole without
    delaying ordinary text. Fails open per chunk."""

    async def transform(text: AsyncIterable[str]) -> AsyncIterator[str]:
        buffer = ""
        script: str | None = None
        async for chunk in text:
            buffer += chunk
            safe, held = _split_safe(buffer)
            if safe:
                script = detect_script(safe) or script
                yield normalize_text(safe, language, script)
            buffer = held
        if buffer:
            yield normalize_text(buffer, language, script)

    return transform
