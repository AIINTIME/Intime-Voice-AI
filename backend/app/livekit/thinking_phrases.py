"""Short "thinking" phrases an agent says while a slow Knowledge Base search is still running.

Played directly by the TTS (not written by the LLM), so Delivery Style's prompt instructions can't
shape them - instead the phrase bank is keyed by the same two settings that matter for a filler:
  * formality  (low / medium / high) -> which words ("ek second" vs "please wait a moment")
  * verbosity  (low / medium / high) -> how long (a sound or two words, a short phrase, a sentence)
Assertiveness is deliberately NOT used: it changes how firm the agent's answers are, which has no
audible effect on a one-second "hold on".

Language comes from the agent's own setting (primary_language, else the first of `languages`, else
the STT language). A language with no bank plays NO filler rather than a wrong-language one.
An agent can also supply its own phrases (`thinking_phrases_custom`), which always win.

Hindi/Marathi/Gujarati/Punjabi/etc. phrases avoid gendered verb forms so they fit any voice.
NOTE: these were written without a native-speaker review - have one person per language read them.
"""

from __future__ import annotations

from collections.abc import Sequence

_Tier = tuple[str, ...]
# (short, medium, long) phrase tiers for one formality level - picked by the agent's verbosity.
_Tiers = tuple[_Tier, _Tier, _Tier]

_VERBOSITY_INDEX = {"low": 0, "medium": 1, "high": 2}


def _flat(a: str, b: str) -> _Tiers:
    """Languages with a compact bank use the same two phrases for every verbosity level."""
    tier: _Tier = (a, b)
    return (tier, tier, tier)


# bank[language][formality] -> (short, medium, long)
BANK: dict[str, dict[str, _Tiers]] = {
    "english": {
        "low": (("Hmm…", "One sec…"), ("Hmm, one second…", "Okay, one sec…"),
                ("Hmm, hang on, let me check that for you…", "Okay, give me just a second, let me look that up…")),
        "medium": (("One moment…", "Let me see…"), ("One moment, please…", "Let me check that…"),
                   ("One moment, please, let me check that for you…", "Sure, let me look into that for you…")),
        "high": (("One moment, please.", "Just a moment."), ("Please allow me a moment.", "One moment while I check."),
                 ("Please allow me a moment while I look into that for you.",
                  "Certainly, one moment while I check that information for you.")),
    },
    "hindi": {
        "low": (("हम्म…", "एक सेकंड…"), ("हम्म, एक सेकंड…", "एक सेकंड, देखते हैं…"),
                ("हम्म, अभी देखते हैं, बस एक सेकंड…", "रुकिए ज़रा, अभी चेक करते हैं…")),
        "medium": (("एक मिनट…", "ज़रा रुकिए…"), ("एक मिनट, देखते हैं…", "जी, एक मिनट रुकिए…"),
                   ("जी, एक मिनट रुकिए, अभी आपके लिए देखते हैं…", "ठीक है, ज़रा एक मिनट, जानकारी देखते हैं…")),
        "high": (("कृपया एक क्षण रुकिए।", "एक क्षण, कृपया।"),
                 ("कृपया थोड़ी प्रतीक्षा कीजिए।", "कृपया एक क्षण प्रतीक्षा करें।"),
                 ("कृपया एक क्षण प्रतीक्षा कीजिए, आपकी जानकारी देखी जा रही है।",
                  "कृपया थोड़ी प्रतीक्षा कीजिए, हम आपके लिए जानकारी देख रहे हैं।")),
    },
    "bengali": {
        "low": (("হুম…", "এক সেকেন্ড…"), ("হুম, এক সেকেন্ড…", "এক সেকেন্ড, দেখছি…"),
                ("হুম, একটু দাঁড়াও, এখনই দেখে নিচ্ছি…", "এক সেকেন্ড, একটু দেখে নিই…")),
        "medium": (("এক মিনিট…", "একটু দাঁড়ান…"), ("এক মিনিট, দেখে নিই…", "একটু অপেক্ষা করুন…"),
                   ("একটু অপেক্ষা করুন, আমি আপনার জন্য দেখে নিচ্ছি…", "ঠিক আছে, এক মিনিট, তথ্যটা দেখে নিচ্ছি…")),
        "high": (("অনুগ্রহ করে একটু অপেক্ষা করুন।", "এক মুহূর্ত, অনুগ্রহ করে।"),
                 ("অনুগ্রহ করে একটু অপেক্ষা করুন।", "দয়া করে এক মুহূর্ত অপেক্ষা করুন।"),
                 ("অনুগ্রহ করে এক মুহূর্ত অপেক্ষা করুন, আমি আপনার তথ্য দেখে নিচ্ছি।",
                  "দয়া করে একটু অপেক্ষা করুন, আপনার জন্য তথ্যটি যাচাই করা হচ্ছে।")),
    },
    "odia": {
        "low": (("ହୁଁ…", "ଏକ ସେକେଣ୍ଡ…"), ("ହୁଁ, ଏକ ସେକେଣ୍ଡ…", "ଟିକେ ରୁହ, ଦେଖୁଛି…"),
                ("ହୁଁ, ଟିକେ ରୁହ, ମୁଁ ଏବେ ଦେଖି ନେଉଛି…", "ଏକ ସେକେଣ୍ଡ, ତୁମ ପାଇଁ ଟିକେ ଦେଖି ନେଉଛି…")),
        "medium": (("ଏକ ମିନିଟ୍…", "ଟିକେ ରୁହନ୍ତୁ…"), ("ଏକ ମିନିଟ୍, ଦେଖୁଛି…", "ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ…"),
                   ("ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ, ମୁଁ ଆପଣଙ୍କ ପାଇଁ ଦେଖି ନେଉଛି…", "ଠିକ୍ ଅଛି, ଏକ ମିନିଟ୍, ସୂଚନାଟି ଦେଖୁଛି…")),
        "high": (("ଦୟାକରି ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ।", "ଏକ ମୁହୂର୍ତ୍ତ, ଦୟାକରି।"),
                 ("ଦୟାକରି ଏକ ମୁହୂର୍ତ୍ତ ଅପେକ୍ଷା କରନ୍ତୁ।", "ଦୟାକରି ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ।"),
                 ("ଦୟାକରି ଏକ ମୁହୂର୍ତ୍ତ ଅପେକ୍ଷା କରନ୍ତୁ, ମୁଁ ଆପଣଙ୍କ ସୂଚନା ଦେଖୁଛି।",
                  "ଦୟାକରି ଟିକେ ଅପେକ୍ଷା କରନ୍ତୁ, ଆପଣଙ୍କ ପାଇଁ ସୂଚନା ଯାଞ୍ଚ କରାଯାଉଛି।")),
    },
    "assamese": {
        "low": (("হুম…", "এক ছেকেণ্ড…"), ("হুম, এক ছেকেণ্ড…", "অলপ ৰ'বা, চাওঁ…"),
                ("হুম, অলপ ৰ'বা, মই এতিয়াই চাই লৈছোঁ…", "এক ছেকেণ্ড, তোমাৰ বাবে অলপ চাই লওঁ…")),
        "medium": (("এক মিনিট…", "অলপ ৰওক…"), ("এক মিনিট, চাওঁ…", "অলপ অপেক্ষা কৰক…"),
                   ("অলপ অপেক্ষা কৰক, মই আপোনাৰ বাবে চাই আছোঁ…", "ঠিক আছে, এক মিনিট, তথ্যখিনি চাই আছোঁ…")),
        "high": (("অনুগ্ৰহ কৰি অলপ অপেক্ষা কৰক।", "এক মুহূৰ্ত, অনুগ্ৰহ কৰি।"),
                 ("অনুগ্ৰহ কৰি এক মুহূৰ্ত অপেক্ষা কৰক।", "অনুগ্ৰহ কৰি অলপ ৰওক।"),
                 ("অনুগ্ৰহ কৰি এক মুহূৰ্ত অপেক্ষা কৰক, মই আপোনাৰ তথ্য চাই আছোঁ।",
                  "অনুগ্ৰহ কৰি অলপ অপেক্ষা কৰক, আপোনাৰ বাবে তথ্য পৰীক্ষা কৰা হৈছে।")),
    },
    # Compact banks: one pair of phrases per formality level, same for every verbosity.
    "marathi": {"low": _flat("हम्म, एक सेकंद…", "एक सेकंद, बघूया…"),
                "medium": _flat("एक मिनिट…", "जरा थांबा, बघूया…"),
                "high": _flat("कृपया एक क्षण थांबा.", "कृपया थोडी प्रतीक्षा करा.")},
    "tamil": {"low": _flat("ம்ம், ஒரு நிமிஷம்…", "ஒரு நிமிஷம், பார்க்கலாம்…"),
              "medium": _flat("ஒரு நிமிடம்…", "கொஞ்சம் காத்திருங்கள்…"),
              "high": _flat("தயவுசெய்து ஒரு நிமிடம் காத்திருக்கவும்.", "தயவுசெய்து சிறிது நேரம் காத்திருக்கவும்.")},
    "telugu": {"low": _flat("హ్మ్, ఒక్క నిమిషం…", "ఒక్క సెకను, చూద్దాం…"),
               "medium": _flat("ఒక్క నిమిషం…", "కొంచెం ఆగండి…"),
               "high": _flat("దయచేసి ఒక్క నిమిషం వేచి ఉండండి.", "దయచేసి కొద్దిసేపు వేచి ఉండండి.")},
    "kannada": {"low": _flat("ಹ್ಮ್, ಒಂದು ನಿಮಿಷ…", "ಒಂದು ಸೆಕೆಂಡ್, ನೋಡೋಣ…"),
                "medium": _flat("ಒಂದು ನಿಮಿಷ…", "ಸ್ವಲ್ಪ ಕಾಯಿರಿ…"),
                "high": _flat("ದಯವಿಟ್ಟು ಒಂದು ನಿಮಿಷ ಕಾಯಿರಿ.", "ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯ ಕಾಯಿರಿ.")},
    "malayalam": {"low": _flat("ഹും, ഒരു മിനിറ്റ്…", "ഒരു സെക്കൻഡ്, നോക്കട്ടെ…"),
                  "medium": _flat("ഒരു മിനിറ്റ്…", "ഒന്ന് കാത്തിരിക്കൂ…"),
                  "high": _flat("ദയവായി ഒരു നിമിഷം കാത്തിരിക്കൂ.", "ദയവായി അൽപ്പം കാത്തിരിക്കൂ.")},
    "gujarati": {"low": _flat("હમ્મ, એક સેકન્ડ…", "એક સેકન્ડ, જોઈએ…"),
                 "medium": _flat("એક મિનિટ…", "જરા રાહ જુઓ…"),
                 "high": _flat("કૃપા કરીને એક ક્ષણ રાહ જુઓ.", "કૃપા કરીને થોડી રાહ જુઓ.")},
    "punjabi": {"low": _flat("ਹੂੰ, ਇੱਕ ਸਕਿੰਟ…", "ਇੱਕ ਸਕਿੰਟ, ਦੇਖਦੇ ਹਾਂ…"),
                "medium": _flat("ਇੱਕ ਮਿੰਟ…", "ਜ਼ਰਾ ਰੁਕੋ ਜੀ…"),
                "high": _flat("ਕਿਰਪਾ ਕਰਕੇ ਇੱਕ ਪਲ ਉਡੀਕ ਕਰੋ।", "ਕਿਰਪਾ ਕਰਕੇ ਥੋੜ੍ਹਾ ਇੰਤਜ਼ਾਰ ਕਰੋ।")},
    "urdu": {"low": _flat("ہمم، ایک سیکنڈ…", "ایک سیکنڈ، دیکھتے ہیں…"),
             "medium": _flat("ایک منٹ…", "ذرا رکیے…"),
             "high": _flat("براہ کرم ایک لمحہ انتظار کیجیے۔", "براہ کرم تھوڑا انتظار کیجیے۔")},
    "arabic": {"low": _flat("همم، لحظة…", "ثانية واحدة…"),
               "medium": _flat("لحظة من فضلك…", "دقيقة واحدة…"),
               "high": _flat("يرجى الانتظار لحظة.", "من فضلك، امهلني لحظة.")},
    "spanish": {"low": _flat("Mmm, un segundo…", "A ver, un momento…"),
                "medium": _flat("Un momento…", "Un momento, por favor…"),
                "high": _flat("Un momento, por favor.", "Permítame un momento, por favor.")},
    "french": {"low": _flat("Hmm, une seconde…", "Alors, un instant…"),
               "medium": _flat("Un instant…", "Un instant, s'il vous plaît…"),
               "high": _flat("Un instant, s'il vous plaît.", "Veuillez patienter un instant.")},
    "german": {"low": _flat("Hmm, einen Moment…", "Moment, ich schau mal…"),
               "medium": _flat("Einen Moment…", "Einen Moment, bitte…"),
               "high": _flat("Einen Moment bitte.", "Bitte haben Sie einen Moment Geduld.")},
}

# Names the Agent Studio stores (primary_language) and the codes the STT-language field uses.
_LANGUAGE_ALIASES: dict[str, str] = {
    "english": "english", "en": "english", "en-in": "english", "en-us": "english", "en-gb": "english",
    "hindi": "hindi", "hi": "hindi", "hi-in": "hindi",
    "bengali": "bengali", "bangla": "bengali", "bn": "bengali", "bn-in": "bengali",
    "marathi": "marathi", "mr": "marathi", "mr-in": "marathi",
    "tamil": "tamil", "ta": "tamil", "ta-in": "tamil",
    "telugu": "telugu", "te": "telugu", "te-in": "telugu",
    "kannada": "kannada", "kn": "kannada", "kn-in": "kannada",
    "malayalam": "malayalam", "ml": "malayalam", "ml-in": "malayalam",
    "gujarati": "gujarati", "gu": "gujarati", "gu-in": "gujarati",
    "punjabi": "punjabi", "pa": "punjabi", "pa-in": "punjabi",
    "odia": "odia", "oriya": "odia", "or": "odia", "or-in": "odia",
    "assamese": "assamese", "as": "assamese", "as-in": "assamese",
    "urdu": "urdu", "ur": "urdu", "ur-in": "urdu", "ur-pk": "urdu",
    "arabic": "arabic", "ar": "arabic",
    "spanish": "spanish", "es": "spanish", "es-es": "spanish", "es-mx": "spanish",
    "french": "french", "fr": "french", "fr-fr": "french",
    "german": "german", "de": "german", "de-de": "german",
}


def resolve_language(primary: str | None, languages: Sequence[str] | None, stt_language: str | None) -> str | None:
    """The bank key for this agent, or None when its language has no bank. With no language set at
    all, English is assumed (the platform default)."""
    candidates = [primary, *(languages or [])[:1], stt_language]
    saw_any = False
    for cand in candidates:
        if not cand or not cand.strip():
            continue
        key = cand.strip().lower()
        if key in ("unknown", "auto", "multi"):
            continue
        saw_any = True
        resolved = _LANGUAGE_ALIASES.get(key)
        if resolved:
            return resolved
    return None if saw_any else "english"


def pick_phrase(
    language: str | None,
    formality: str | None,
    verbosity: str | None,
    custom: Sequence[str] | None,
    counter: int,
) -> str | None:
    """One phrase to speak, rotating through the candidates by `counter` so a caller doesn't hear
    the same words every turn. Custom phrases (if any) always win; no bank for the language -> None."""
    cleaned = [p.strip() for p in (custom or []) if p and p.strip()]
    if cleaned:
        return cleaned[counter % len(cleaned)]
    if not language or language not in BANK:
        return None
    by_formality = BANK[language]
    tiers = by_formality.get(formality or "medium") or by_formality["medium"]
    phrases = tiers[_VERBOSITY_INDEX.get(verbosity or "medium", 1)]
    return phrases[counter % len(phrases)]
