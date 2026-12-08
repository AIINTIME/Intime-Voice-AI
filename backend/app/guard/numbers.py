"""Finds every number in a sentence, however it is written, so the price guard can compare it with evidence.

What it reads: digits in any script (Devanagari, Bengali, Arabic-Indic and so on become ASCII first), Indian and
Western digit grouping (20,00,000), decimals (1.5 crore), and amount words in English, Hindi and Bengali ("twenty
lakh", "बीस लाख", "বিশ লাখ"). A figure and a scale word become one value (20 lakh = 2,000,000).

What it ignores: everyday small words ("one moment", "do", "ek") that carry no scale and are below 20. A scale word
whose multiplier cannot be read (an unknown word before "lakh") is returned with value None. The guard treats that as
unverifiable, never as "no number".

The Hindi and Bengali word lists are a starting set [TO CONFIRM] with a native speaker. Anything the lists miss
shows up as "no number found", which is why shadow mode runs first.

Pure code: no I/O, no model, no logging.
"""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Iterable


@dataclass(frozen=True)
class FoundNumber:
    value: Decimal | None  # None = an amount word whose multiplier could not be read
    raw: str  # for tests and in-memory use only. Never log it.


def _norm(word: str) -> str:
    return unicodedata.normalize("NFKC", word).casefold()


def normalize_digits(text: str) -> str:
    """Every Unicode decimal digit becomes its ASCII digit. Other characters are untouched."""
    out = []
    for ch in text:
        if ch.isdigit() and not ch.isascii():
            try:
                out.append(str(unicodedata.digit(ch)))
                continue
            except ValueError:
                pass
        out.append(ch)
    return "".join(out)


def _table(spec: dict[int, str]) -> dict[str, int]:
    return {_norm(w): v for v, words in spec.items() for w in words.split()}


# value -> space separated spellings. Hundreds and above are "scale" words, below.
_SMALL = _table(
    {
        0: "zero shunya shoonya शून्य শূন্য",
        1: "one ek एक এক an a",
        2: "two do दो dui দুই",
        3: "three teen तीन tin তিন",
        4: "four char चार চার",
        5: "five paanch panch पाँच पांच পাঁচ",
        6: "six chhe chhah छह छः छै choy ছয়",
        7: "seven saat सात সাত",
        8: "eight aath आठ আট",
        9: "nine nau नौ noy নয়",
        10: "ten das दस dosh দশ",
        11: "eleven gyarah ग्यारह এগারো",
        12: "twelve barah बारह বারো",
        13: "thirteen terah तेरह তেরো",
        14: "fourteen chaudah चौदह চৌদ্দ",
        15: "fifteen pandrah पंद्रह पन्द्रह পনেরো",
        16: "sixteen solah सोलह ষোলো",
        17: "seventeen satrah सत्रह সতেরো",
        18: "eighteen atharah अठारह আঠারো",
        19: "nineteen unnis उन्नीस উনিশ",
        20: "twenty bees बीस bish বিশ",
        25: "pachchis पच्चीस পঁচিশ",
        30: "thirty tees तीस trish ত্রিশ",
        40: "forty chalis चालीस challish চল্লিশ",
        50: "fifty pachas पचास ponchash পঞ্চাশ",
        60: "sixty saath साठ ষাট",
        70: "seventy sattar सत्तर সত্তর",
        75: "pachhattar पचहत्तर",
        80: "eighty assi अस्सी আশি",
        90: "ninety nabbe नब्बे নব্বই",
    }
)
_ARTICLES = {_norm("a"), _norm("an")}
_HUNDRED = _table({100: "hundred sau सौ শো শ"})
_SCALES = _table(
    {
        1_000: "thousand thousands hazaar hazar hajar हज़ार हजार হাজার",
        100_000: "lakh lakhs lac lacs lakh लाख লাখ লক্ষ lokkho",
        1_000_000: "million millions",
        10_000_000: "crore crores koti करोड़ करोड कोटि কোটি",
        1_000_000_000: "billion billions",
    }
)
_AND = {_norm("and"), _norm("aur"), _norm("ar")}


def _tokenize(text: str) -> list[tuple[str, str]]:
    """[("num", "20000"), ("word", "lakh")]. Digits with grouping commas and one decimal point are one token."""
    text = normalize_digits(unicodedata.normalize("NFKC", text))
    tokens: list[tuple[str, str]] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch.isdigit():
            j = i
            while j < n and (
                text[j].isdigit() or (text[j] in ",." and j + 1 < n and text[j + 1].isdigit() and text[j - 1].isdigit())
            ):
                j += 1
            tokens.append(("num", text[i:j].replace(",", "")))
            i = j
        elif ch.isalpha() or unicodedata.category(ch).startswith("M"):
            j = i
            while j < n and (text[j].isalpha() or unicodedata.category(text[j]).startswith("M") or text[j] in "'’"):
                j += 1
            tokens.append(("word", text[i:j].casefold()))
            i = j
        else:
            i += 1
    return tokens


def _scale_of(word: str) -> int | None:
    if word in _HUNDRED:
        return _HUNDRED[word]
    return _SCALES.get(word)


def extract_numbers(text: str, harmless_units: Iterable[str] = ()) -> list[FoundNumber]:
    """Every number in `text`. A number directly followed by a word in `harmless_units` ("3 BHK") is skipped."""
    harmless = {_norm(u) for u in harmless_units if u}
    tokens = _tokenize(text or "")
    found: list[FoundNumber] = []
    i, n = 0, len(tokens)

    def next_word(k: int) -> str | None:
        return tokens[k][1] if k < n and tokens[k][0] == "word" else None

    while i < n:
        kind, tok = tokens[i]
        if kind == "num":
            try:
                value = Decimal(tok)
            except InvalidOperation:
                i += 1
                continue
            raw = [tok]
            j = i + 1
            scale = _scale_of(next_word(j) or "")
            if scale is not None:
                value *= scale
                raw.append(tokens[j][1])
                j += 1
                # "2 lakh 50 thousand": a smaller scaled figure straight after adds on
                last = scale
                while j + 1 < n and tokens[j][0] == "num" and _scale_of(next_word(j + 1) or "") not in (None,):
                    nxt = _scale_of(tokens[j + 1][1])
                    if nxt is None or nxt >= last:
                        break
                    try:
                        value += Decimal(tokens[j][1]) * nxt
                    except InvalidOperation:
                        break
                    raw += [tokens[j][1], tokens[j + 1][1]]
                    last = nxt
                    j += 2
            if next_word(j) in harmless:
                i = j + 1
                continue
            found.append(FoundNumber(value, " ".join(raw)))
            i = j
            continue
        if kind == "word" and (tok in _SMALL or _scale_of(tok) is not None or tok in _HUNDRED):
            j = i
            total, current = Decimal(0), Decimal(0)
            has_scale = unreadable = False
            biggest_small = 0
            raw = []
            prev_small = False
            while j < n and tokens[j][0] == "word":
                w = tokens[j][1]
                scale = _scale_of(w)
                if w in _SMALL and scale is None:
                    current += _SMALL[w]
                    biggest_small = max(biggest_small, _SMALL[w])
                    prev_small = True
                elif scale is not None:
                    has_scale = True
                    multiplier = current
                    if multiplier == 0:
                        # "a lakh" has an article in _SMALL (value 1). Nothing at all before the scale word: unreadable.
                        unreadable = True
                        multiplier = Decimal(1)
                    if scale == 100:
                        current = multiplier * 100
                    else:
                        total += multiplier * scale
                        current = Decimal(0)
                    prev_small = False
                elif w in _AND and j + 1 < n and tokens[j + 1][0] == "word" and (tokens[j + 1][1] in _SMALL or _scale_of(tokens[j + 1][1]) is not None):
                    pass
                else:
                    break
                raw.append(w)
                j += 1
            if has_scale and unreadable and len(raw) == 1:
                value: Decimal | None = None
            elif has_scale or biggest_small >= 20:
                value = total + current
            else:
                i = max(j, i + 1)
                continue
            if next_word(j) in harmless:
                i = j + 1
                continue
            found.append(FoundNumber(value, " ".join(raw)))
            i = max(j, i + 1)
            continue
        i += 1
    return found
