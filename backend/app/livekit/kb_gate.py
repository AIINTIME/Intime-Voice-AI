"""Decides whether a caller's turn needs a Knowledge Base search at all.

Why: the KB step (embedding call + Pinecone search) costs ~1-1.5 s per turn. Short acknowledgements
("yes", "okay", "haan", "ঠিক আছে", "ହଁ", "হয়") can't be answered from a KB, so searching for them only
adds a pause before the agent speaks.

Design rule: SEARCH IS THE DEFAULT. A turn is skipped only when it is certain to be a pure filler:
  1. it is short (<= MAX_TOKENS words and <= MAX_CHARS characters),
  2. it has no question mark (any script), and
  3. EVERY word of it belongs to a known filler phrase (see FILLERS).
Anything else - including any language or word not listed here - is searched exactly as before, so a
gap in the lists can only cost the old delay, never a wrong answer.

Matching is script-agnostic: Unicode-normalised, case-folded, punctuation stripped (including the
Indic danda), so it works the same for every language. Filler lists exist for every language the
Agent Studio offers: English, Hindi, Bangla, Marathi, Tamil, Telugu, Kannada, Malayalam, Gujarati,
Punjabi, Odia, Assamese, Urdu, Arabic, Spanish, French, German - each in native script plus a
common romanised (Hinglish-style) spelling, since STT often returns the latter for mixed speech.
"""

from __future__ import annotations

import unicodedata

MAX_TOKENS = 4
MAX_CHARS = 40
_MAX_PHRASE_TOKENS = 3

_QUESTION_MARKS = ("?", "？", "؟", "¿", "՞")

# One entry per phrase; 1-3 words each. Keep these SHORT and unambiguous - when unsure, leave a
# word out (a missing filler costs only the old delay; a wrong one could skip a real question).
_RAW_FILLERS: dict[str, list[str]] = {
    "english": [
        "hello", "hi", "hey", "yes", "yeah", "yep", "yup", "no", "nope", "ok", "okay", "k", "fine",
        "sure", "right", "alright", "all right", "thanks", "thank you", "thankyou", "thanks a lot",
        "bye", "goodbye", "hmm", "hm", "hmmm", "mm", "mhm", "uh", "um", "uh huh", "oh", "ah",
        "i see", "got it", "go on", "go ahead", "please", "wait", "one moment", "one second",
        "just a moment", "just a second", "hold on", "sorry", "pardon", "good", "great", "nice",
        "cool", "correct", "exactly", "continue", "yes please", "no thanks", "no thank you",
        "good morning", "good afternoon", "good evening",
    ],
    "hindi": [
        "हाँ", "हां", "हाँ जी", "हां जी", "जी", "जी हाँ", "जी हां", "नहीं", "नही", "नहीं जी",
        "ठीक है", "ठीक", "ठीक है जी", "अच्छा", "अच्छा जी", "ओके", "हेलो", "हैलो", "हलो", "नमस्ते",
        "नमस्कार", "धन्यवाद", "शुक्रिया", "थैंक्स", "बाय", "अलविदा", "हम्म", "ओह", "रुकिए", "रुको",
        "एक मिनट", "एक सेकंड", "बोलिए", "बोलो", "जी बोलिए", "सही", "बिल्कुल", "समझ गया", "समझ गई",
        "माफ कीजिए",
        "haan", "haa", "han", "ha", "haan ji", "ji", "ji haan", "nahi", "nahin", "nai", "theek hai",
        "theek", "thik hai", "thik", "accha", "achha", "acha", "achha ji", "namaste", "namaskar",
        "dhanyavad", "dhanyawad", "shukriya", "ruko", "rukiye", "ek minute", "ek second", "boliye",
        "bolo", "sahi", "bilkul", "samajh gaya", "samajh gayi", "maaf kijiye",
    ],
    "bengali": [
        "হ্যাঁ", "হ্যা", "জি", "জি হ্যাঁ", "না", "নাহ", "ঠিক আছে", "ঠিক", "আচ্ছা", "ওকে", "হ্যালো",
        "হ্যালো", "নমস্কার", "ধন্যবাদ", "থ্যাঙ্ক ইউ", "বাই", "হুম", "হুমম", "দাঁড়ান", "দাঁড়াও",
        "একটু দাঁড়ান", "এক মিনিট", "একটু অপেক্ষা করুন", "বলুন", "বলো", "বুঝেছি", "বুঝলাম", "দুঃখিত",
        "hyan", "ji", "na", "thik ache", "thik achhe", "bolun", "bujhechi", "bujhlam", "dhonnobad",
        "dhanyabad",
    ],
    "marathi": [
        "हो", "होय", "हो जी", "नाही", "ठीक आहे", "बरं", "बरं आहे", "बरोबर", "हॅलो", "बाय", "थांबा",
        "बोला", "सांगा", "समजलं", "कळलं", "माफ करा", "आभारी",
        "ho", "hoy", "nahi", "thik aahe", "theek aahe", "bara", "barobar", "thamba", "bola", "sanga",
        "samajla", "kalala",
    ],
    "tamil": [
        "ஆமா", "ஆம்", "ஆமாம்", "ஆமாங்க", "இல்லை", "இல்ல", "சரி", "சரிங்க", "ஓகே", "வணக்கம்", "நன்றி",
        "ஹலோ", "பை", "ம்ம்", "ம்", "ஒரு நிமிடம்", "ஒரு நிமிஷம்", "சொல்லுங்க", "புரிந்தது",
        "புரிஞ்சுது", "புரிஞ்சது",
        "aama", "aam", "illa", "illai", "sari", "saringa", "vanakkam", "nandri", "puriyuthu",
        "purinjuthu", "sollunga", "oru nimisham",
    ],
    "telugu": [
        "అవును", "అవునండి", "కాదు", "లేదు", "సరే", "సరేనండి", "ఓకే", "నమస్తే", "ధన్యవాదాలు", "హలో",
        "బై", "హ్మ్", "ఒక నిమిషం", "చెప్పండి", "అర్థమైంది", "ఆగండి", "అలాగే",
        "avunu", "kadu", "ledu", "sare", "sarenandi", "cheppandi", "arthamayindi", "aagandi", "alage",
        "dhanyavadalu",
    ],
    "kannada": [
        "ಹೌದು", "ಇಲ್ಲ", "ಸರಿ", "ಓಕೆ", "ನಮಸ್ಕಾರ", "ಧನ್ಯವಾದ", "ಧನ್ಯವಾದಗಳು", "ಹಲೋ", "ಬೈ", "ಹ್ಮ್",
        "ಒಂದು ನಿಮಿಷ", "ಹೇಳಿ", "ಅರ್ಥವಾಯಿತು", "ಆಯ್ತು",
        "houdu", "illa", "sari", "namaskara", "dhanyavada", "heli", "arthavayitu", "aytu",
        "ondu nimisha",
    ],
    "malayalam": [
        "അതെ", "ഉവ്വ്", "അല്ല", "ഇല്ല", "ശരി", "ശരിയാണ്", "ഓക്കെ", "ഒക്കെ", "നമസ്കാരം", "നന്ദി",
        "ഹലോ", "ബൈ", "ഹും", "ഒരു മിനിറ്റ്", "പറയൂ", "മനസ്സിലായി",
        "athe", "alla", "illa", "sheri", "shari", "namaskaram", "nanni", "parayu", "manasilayi",
        "oru minute",
    ],
    "gujarati": [
        "હા", "હા જી", "જી", "ના", "નહીં", "ઠીક છે", "ઠીક", "સારું", "બરાબર", "ઓકે", "નમસ્તે",
        "નમસ્કાર", "આભાર", "ધન્યવાદ", "હેલો", "હલો", "બાય", "હમ્મ", "એક મિનિટ", "રાહ જુઓ", "બોલો",
        "સમજાયું", "સમજી ગયો", "માફ કરજો",
        "haa", "ha ji", "na", "nahi", "thik chhe", "saru", "barabar", "aabhar", "samjayu",
        "samji gayo",
    ],
    "punjabi": [
        "ਹਾਂ", "ਹਾਂ ਜੀ", "ਜੀ", "ਨਹੀਂ", "ਨਹੀਂ ਜੀ", "ਠੀਕ ਹੈ", "ਠੀਕ", "ਅੱਛਾ", "ਅੱਛਾ ਜੀ", "ਓਕੇ", "ਸਤ ਸ੍ਰੀ ਅਕਾਲ",
        "ਨਮਸਤੇ", "ਧੰਨਵਾਦ", "ਸ਼ੁਕਰੀਆ", "ਹੈਲੋ", "ਬਾਏ", "ਹੂੰ", "ਇੱਕ ਮਿੰਟ", "ਰੁਕੋ", "ਦੱਸੋ", "ਬੋਲੋ",
        "ਸਮਝ ਗਿਆ", "ਸਮਝ ਗਈ", "ਮਾਫ਼ ਕਰਨਾ",
        "haanji", "sat sri akal", "dhannvaad", "dasso", "theek aa",
    ],
    "odia": [
        "ହଁ", "ହଁ ଜି", "ହୁଁ", "ଜି", "ଜି ହଁ", "ନା", "ନାହିଁ", "ଠିକ୍ ଅଛି", "ଠିକ ଅଛି", "ଠିକ୍", "ଠିକ",
        "ଆଚ୍ଛା", "ଓକେ", "ହେଲୋ", "ହାଲୋ", "ନମସ୍କାର", "ଧନ୍ୟବାଦ", "ବାଏ", "ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ",
        "ଟିକେ ରୁହନ୍ତୁ", "ଏକ ମିନିଟ୍", "ଏକ ମିନିଟ", "କୁହନ୍ତୁ", "ବୁଝିଲି", "ବୁଝିଲେ", "ବୁଝିଗଲି", "କ୍ଷମା କରନ୍ତୁ",
        "hau", "ji", "na", "nahin", "thik achhi", "thik achi", "thik ache", "kuhantu", "bujhili",
        "bujhile", "dhanyabad",
    ],
    "assamese": [
        "হয়", "হয় হয়", "হ'ব", "নহয়", "নাই", "ঠিক", "ঠিকেই আছে", "ঠিক আছে", "বাৰু", "আচ্ছা", "অ'", "ওকে",
        "নমস্কাৰ", "নমস্কার", "ধন্যবাদ", "হেল্লো", "হেলো", "বাই", "হুম", "অলপ ৰওক", "এক মিনিট", "কওক",
        "কোৱা", "বুজিলোঁ", "বুজি পালোঁ", "ক্ষমা কৰিব",
        "hoy", "hoi", "noy", "nohoi", "baru", "thik ase", "thikei ase", "kowok", "bujilu",
    ],
    "urdu": [
        "جی", "جی ہاں", "ہاں", "ہاں جی", "نہیں", "نہیں جی", "ٹھیک ہے", "ٹھیک", "اچھا", "اوکے", "ہیلو",
        "سلام", "السلام علیکم", "وعلیکم السلام", "شکریہ", "مہربانی", "بائے", "خدا حافظ", "ہمم",
        "ایک منٹ", "رکیے", "رکو", "بولیے", "بتائیے", "سمجھ گیا", "سمجھ گئی", "صحیح", "بالکل",
        "معاف کیجیے",
    ],
    "arabic": [
        "نعم", "أيوه", "ايوه", "أجل", "لا", "حسنا", "حسناً", "طيب", "تمام", "أوكي", "اوكي", "مرحبا",
        "أهلا", "اهلا", "السلام عليكم", "وعليكم السلام", "شكرا", "شكراً", "شكرا لك", "مع السلامة",
        "همم", "لحظة", "لحظة من فضلك", "دقيقة", "انتظر", "تفضل", "فهمت", "عفوا", "معذرة", "صح",
        "بالضبط",
        "naam", "aywa", "aiwa", "la", "tamam", "tayyib", "marhaba", "ahlan", "shukran",
    ],
    "spanish": [
        "sí", "si", "no", "vale", "claro", "bueno", "bien", "de acuerdo", "ok", "okay", "hola",
        "gracias", "muchas gracias", "adiós", "adios", "hasta luego", "mm", "eh", "ajá", "entiendo",
        "entendido", "perfecto", "un momento", "un segundo", "espera", "espere", "dime", "dígame",
        "diga", "perdón", "disculpe", "buenos días", "buenas tardes", "buenas noches", "exacto",
    ],
    "french": [
        "oui", "ouais", "non", "d'accord", "ok", "okay", "bien", "très bien", "bon", "bonjour",
        "salut", "allô", "allo", "merci", "merci beaucoup", "au revoir", "hum", "euh", "ah",
        "je vois", "compris", "parfait", "un moment", "un instant", "une seconde", "attendez",
        "dites", "pardon", "excusez-moi", "exactement", "bonsoir",
    ],
    "german": [
        "ja", "jawohl", "nein", "nee", "okay", "ok", "gut", "genau", "klar", "alles klar",
        "in ordnung", "hallo", "guten tag", "guten morgen", "guten abend", "danke", "danke schön",
        "vielen dank", "tschüss", "auf wiedersehen", "hm", "äh", "ach so", "verstanden",
        "ich verstehe", "moment", "einen moment", "bitte", "entschuldigung", "richtig", "sicher",
        "weiter",
    ],
}


def normalize(text: str) -> str:
    """Script-agnostic canonical form: NFKC, lower-case, zero-width joiners removed, every
    punctuation/symbol character dropped (apostrophes kept so "d'accord" stays one word; hyphens
    become spaces so "uh-huh" == "uh huh"), whitespace collapsed."""
    s = unicodedata.normalize("NFKC", text).casefold()
    out: list[str] = []
    for ch in s:
        if ch in ("‌", "‍", "​", "﻿"):
            continue
        if ch in ("'", "’", "ʼ"):
            out.append("'")
        elif ch.isspace() or ch in ("-", "‐", "‑", "–", "—"):
            out.append(" ")
        elif unicodedata.category(ch)[0] in ("P", "S"):
            out.append(" ")
        else:
            out.append(ch)
    return " ".join("".join(out).split())


FILLERS: frozenset[str] = frozenset(
    p
    for phrases in _RAW_FILLERS.values()
    for p in (normalize(x) for x in phrases)
    if p and len(p.split()) <= _MAX_PHRASE_TOKENS
)


def _covered_by_fillers(tokens: list[str]) -> bool:
    """True if the token list can be split, with no leftovers, into known filler phrases."""
    n = len(tokens)
    reachable = [False] * (n + 1)
    reachable[0] = True
    for i in range(n):
        if not reachable[i]:
            continue
        for size in range(1, _MAX_PHRASE_TOKENS + 1):
            j = i + size
            if j <= n and " ".join(tokens[i:j]) in FILLERS:
                reachable[j] = True
    return reachable[n]


def is_filler_turn(text: str | None) -> bool:
    """True only when the turn is certainly a pure acknowledgement that needs no KB search."""
    if not text:
        return False
    if any(q in text for q in _QUESTION_MARKS):
        return False
    norm = normalize(text)
    if not norm or len(norm) > MAX_CHARS:
        return False
    tokens = norm.split()
    if len(tokens) > MAX_TOKENS:
        return False
    return _covered_by_fillers(tokens)
