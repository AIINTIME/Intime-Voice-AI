"""Reads the caller's latest turn as a clean yes or a clear no. Plain word lists, no model (a model call adds 300 to 600 ms).

Strict on purpose: a turn is a yes only when EVERY word belongs to a short yes vocabulary and at least one word is a
real yes. "Yes but make it Sunday", "yes and cancel the other one" and "maybe" are not a yes. A negative word anywhere
means not a yes. A gap in the lists can only cause one more confirmation question, never a wrong action.

Hindi and Bengali words are a starting set [TO CONFIRM] with a native speaker.
"""

from __future__ import annotations

from app.livekit import kb_gate


def _set(words: str) -> frozenset[str]:
    return frozenset(kb_gate.normalize(w) for w in words.split())


_STRONG_YES = _set(
    "yes yeah yep yup ok okay sure correct right confirm confirmed absolutely definitely alright "
    "haan han ha haa ji jee theek thik bilkul sahi "
    "हाँ हां हा जी ठीक बिल्कुल सही "
    "হ্যাঁ হ্যা হাঁ জি ঠিক ওকে"
)
_FILLER = _set(
    "please go ahead do it that is thats that's sir madam hai kar dijiye dena den kijiye "
    "है कर दीजिए दीजिये करिए आছে আছে করুন"
)
_NEGATIVE = _set(
    "no nope nah not never don't dont stop wait cancel nahi nahin nai na mat ruko rukiye "
    "नहीं नही ना न मत रुको रुकिए না নাহ থামুন"
)
_MAX_NO_WORDS = 4


def is_yes(text: str) -> bool:
    tokens = kb_gate.normalize(text or "").split()
    if not tokens or any(t in _NEGATIVE for t in tokens):
        return False
    if not all(t in _STRONG_YES or t in _FILLER for t in tokens):
        return False
    core = [t for t in tokens if t != "please"]
    return any(t in _STRONG_YES for t in tokens) or core in (["go", "ahead"], ["do", "it"], ["kar", "do"])


def is_no(text: str) -> bool:
    tokens = kb_gate.normalize(text or "").split()
    return bool(tokens) and len(tokens) <= _MAX_NO_WORDS and any(t in _NEGATIVE for t in tokens)
