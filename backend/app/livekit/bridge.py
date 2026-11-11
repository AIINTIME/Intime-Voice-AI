"""State and wake-word logic for a bridged (three-way) call transfer.

After an answered bridge transfer the caller and a human are talking and the AI is still in the room. The AI hears only
the caller's phone leg (a second listener hears the human), so left alone it answered every caller sentence and its idle
timer even said "are you still there?" and hung up while the human was talking. While a bridge is active the AI therefore
stays silent and speaks only when it is spoken TO, not ABOUT:

  "Sahos, how does the alert work?"          -> answers          (addressed)
  "Yes, we have built Sahos for women safety" -> silent           (a description, said to the other person)
  "ask Sahos"                                 -> "Did you need me?" (unclear, at most once per 45 s)
  "...and the date?" right after an answer    -> answers          (8 s follow-up window, no name needed)

Pure functions and a small state object, no LiveKit imports, so it is cheap to test.
"""

import difflib
import re
import time
from dataclasses import dataclass, field
from typing import Callable

# Words that describe a role rather than name the agent; a caller saying just "agent" to the human must not wake the AI.
_ROLE_WORDS = {"agent", "assistant", "bot"}

# Phrases anyone might use to call an AI assistant, whatever its name.
GENERIC_PHRASES = ("ai assistant", "virtual assistant", "voice assistant", "ai agent", "voice agent")

FOLLOW_UP_S = 8.0
CHECK_IN_COOLDOWN_S = 45.0
# A nameless sentence inside the follow-up window is answered only if it is short ("and the date?"). A long one is
# usually the caller talking to the human ("Okay John, so about the Saturday price, can you do a discount?").
FOLLOW_UP_MAX_WORDS = 8
# How long the AI stays hushed after the human says "Sahos, one second" / "please be silent" (unless told to go ahead).
HUSH_S = 60.0

# detect_command() results.
HUSH, RESUME = "hush", "resume"

# Said TO the AI (it needs the name): stop talking and wait.
HUSH_PHRASES = (
    "be silent", "silent", "silence", "be quiet", "quiet", "shh", "shush", "stop", "stop talking", "hold on", "hang on",
    "one second", "one moment", "just a second", "just a moment", "a second", "a moment", "give me a second",
    "give me a moment", "wait", "pause", "enough", "let me", "i will tell", "i'll tell", "i will handle", "i'll handle",
    "not now", "leave it",
)
# Clear enough to count WITHOUT the name, but only from the human and only while the AI is speaking.
STRONG_HUSH_PHRASES = ("be silent", "silent", "silence", "be quiet", "quiet", "shh", "shush", "stop talking", "enough")
# Said TO the AI while it is hushed: carry on.
RESUME_PHRASES = (
    "go ahead", "continue", "carry on", "you can speak", "you can talk", "you can continue", "you may speak", "proceed",
    "resume", "unmute", "your turn",
)
_COMMAND_MAX_WORDS = 10  # a command is short; a long sentence that merely contains "wait" is conversation

# What the caller/human's sentence did with the name.
ADDRESSED, UNCLEAR, MENTION, NONE = "addressed", "unclear", "mention", "none"
_RANK = {ADDRESSED: 3, UNCLEAR: 2, MENTION: 1, NONE: 0}

# decide() results.
ANSWER, CHECK_IN, IGNORE = "answer", "check_in", "ignore"

_SEPARATORS = re.compile(r"\s[-–—:|]\s|[:|]")
_NON_WORD = re.compile(r"[^a-z0-9' ]+")
_SENTENCE_SPLIT = re.compile(r"[.?!;\n]+")
_FUZZY_RATIO = 0.8
_FUZZY_MIN_LEN = 5  # shorter names must match exactly, or ordinary words would wake the AI

# Words that let a name count as a call-out ("hey Sahos, ...").
_GREETINGS = {
    "hey", "hi", "hello", "ok", "okay", "so", "well", "yes", "yeah", "please", "excuse", "me", "sorry", "and", "now",
    "right", "alright", "um", "uh",
}
# Right after the name: something is being asked of "you".
_CUES_DIRECT = {
    "please", "tell", "help", "confirm", "explain", "repeat", "check", "show", "give", "say", "listen", "what", "whats",
    "what's", "how", "why", "when", "where", "who",
}
_MODALS_BEFORE_YOU = {"can", "could", "would", "will", "do", "did", "are"}
# Right after the name: a plain statement ABOUT it ("Sahos is a safety app", "Sahos can handle this").
_STATEMENT_AFTER = {
    "is", "was", "can", "could", "will", "would", "does", "has", "have", "helps", "handles", "provides", "works",
    "also", "only", "just", "which", "that", "for", "with", "to", "and", "in", "on", "at", "by",
}
# Right before the name: describing it or pointing at it ("we built Sahos", "about Sahos", "the Sahos app").
_BLOCKERS_BEFORE = {
    "built", "called", "named", "using", "use", "uses", "with", "for", "about", "our", "the", "this", "that", "of", "by",
    "from", "launched", "introducing", "meet", "like", "than", "to", "is", "was", "are", "as", "on", "in", "at", "a",
    "an", "your", "my", "their", "his", "her", "its", "these", "those", "new",
}
_ARTICLES = {"the", "a", "an"}
# "Sahos is it booked?" / "Sahos does it work": a verb-first QUESTION to the AI, not a statement about it. Counts when the
# sentence ends with "?" or the verb is followed by a pronoun subject ("is IT booked"); speech recognition often leaves
# out the comma that would otherwise show it is a call-out.
_QUESTION_VERBS = {
    "is", "was", "are", "were", "does", "did", "do", "has", "have", "can", "could", "will", "would", "should",
}
_QUESTION_SUBJECTS = {"it", "this", "that", "there", "he", "she", "they", "we", "i"}
# Words that can sit before a comma at the start of a sentence WITHOUT being somebody's name ("Yes, and the date?").
_NOT_A_NAME = _GREETINGS | {
    "sure", "thanks", "thank", "great", "fine", "good", "cool", "also", "then", "but", "actually", "wait", "hmm", "oh",
    "no", "nope", "yep", "exactly", "perfect", "nice", "however", "meanwhile", "anyway", "first", "second", "finally",
}
# Right before the name, telling someone else to use it ("ask Sahos"): unclear whether the AI should join in.
_DIRECTIVE_BEFORE = {"ask", "asking", "asked", "tell", "told", "let", "see", "check", "try"}


def normalize(text: str | None) -> str:
    """lower-case words separated by single spaces; punctuation dropped, apostrophes kept ("women's")."""
    t = (text or "").lower().replace("’", "'")
    return " ".join(_NON_WORD.sub(" ", t).split())


@dataclass
class _Token:
    word: str
    comma_before: bool
    comma_after: bool


def _tokens(sentence: str) -> list[_Token]:
    out: list[_Token] = []
    comma_before = False
    for raw in sentence.lower().replace("’", "'").split():
        word = re.sub(r"[^a-z0-9']", "", raw)
        comma_after = raw.endswith(",")
        if not word:
            if comma_after and out:
                out[-1].comma_after = True
            comma_before = comma_after or comma_before
            continue
        out.append(_Token(word, comma_before, comma_after))
        comma_before = comma_after
    return out


def _word_matches(heard: str, expected: str) -> bool:
    """Exact, or (for words of 5+ letters) a close speech-recognition slip such as "sahus" for "sahos"."""
    if heard == expected:
        return True
    if len(expected) < _FUZZY_MIN_LEN:
        return False
    return difflib.SequenceMatcher(None, heard, expected).ratio() >= _FUZZY_RATIO


def _classify_occurrence(tokens: list[_Token], i: int, n: int, *, generic: bool, is_question: bool = False) -> str:
    words = [t.word for t in tokens]
    before, after = words[:i], words[i + n :]
    if generic:
        while before and before[-1] in _ARTICLES:  # "can the AI assistant confirm..." is a call-out, "the" is natural
            before = before[:-1]
    comma_after, comma_before = tokens[i + n - 1].comma_after, tokens[i].comma_before

    start_vocative = len(before) <= 3 and all(b in _GREETINGS for b in before)
    tail_vocative = not after and (comma_before or "you" in before)
    inverted_question = bool(after) and after[0] in _QUESTION_VERBS and (
        is_question or (len(after) > 1 and after[1] in _QUESTION_SUBJECTS)
    )
    cue_after = bool(after) and (
        after[0] in _CUES_DIRECT
        or (after[0] in _MODALS_BEFORE_YOU and len(after) > 1 and after[1] == "you")
        or inverted_question
    )
    statement_after = bool(after) and after[0] in _STATEMENT_AFTER and not cue_after
    blocker_before = bool(before) and before[-1] in _BLOCKERS_BEFORE
    directive_before = bool(before) and before[-1] in _DIRECTIVE_BEFORE

    if comma_after or (start_vocative and not statement_after) or tail_vocative or (cue_after and not blocker_before):
        return ADDRESSED
    if directive_before:
        return UNCLEAR
    if blocker_before or statement_after:
        return MENTION
    return UNCLEAR


@dataclass
class WakeWords:
    """What may be said to address the AI: `names` (tolerate small speech-recognition slips) and `generic` phrases."""

    names: list[str] = field(default_factory=list)
    generic: list[str] = field(default_factory=lambda: list(GENERIC_PHRASES))

    def classify(self, text: str | None) -> str:
        """Was the AI spoken TO (addressed), maybe (unclear), merely spoken ABOUT (mention) or not named at all (none)?
        Looked at sentence by sentence, so "We built Sahos for safety. Sahos, what's the response time?" is addressed."""
        best = NONE
        # Split keeping each sentence's closing punctuation, so a "?" can show that "Sahos is it booked?" is a question.
        parts = re.split(r"([.?!;\n]+)", text or "")
        sentences = parts[0::2]
        endings = parts[1::2] + [""]
        for sentence, ending in zip(sentences, endings):
            is_question = "?" in ending
            tokens = _tokens(sentence)
            if not tokens:
                continue
            words = [t.word for t in tokens]
            for phrases, generic in ((self.names, False), (self.generic, True)):
                for phrase in phrases:
                    target = phrase.split()
                    n = len(target)
                    if not target or len(phrase) < 3 or n > len(words):
                        continue
                    for i in range(len(words) - n + 1):
                        if all(
                            (words[i + j] == target[j]) if generic else _word_matches(words[i + j], target[j])
                            for j in range(n)
                        ):
                            kind = _classify_occurrence(tokens, i, n, generic=generic, is_question=is_question)
                            if _RANK[kind] > _RANK[best]:
                                best = kind
                                if best == ADDRESSED:
                                    return best
        return best

    def matches(self, text: str | None) -> bool:
        """True only when the AI is spoken TO."""
        return self.classify(text) == ADDRESSED


def wake_words(agent_name: str | None) -> WakeWords:
    """Name-based phrases for one agent: the full name, the name without role words ("Order Tracking Agent" ->
    "order tracking"), and the part before a separator ("Sahos - Women's Safety Agent" -> "sahos"). Deliberately NOT
    each single word of a role name ("admission"): ordinary conversation with the human would keep waking the AI."""
    raw = agent_name or ""
    candidates = [raw]
    head = _SEPARATORS.split(raw, maxsplit=1)[0] if _SEPARATORS.search(raw) else ""
    if head:
        candidates.append(head)
    names: list[str] = []
    for cand in candidates:
        norm = normalize(cand)
        words = norm.split()
        variants = [norm]
        trimmed = [w for w in words if w not in _ROLE_WORDS]
        if trimmed and trimmed != words:
            variants.append(" ".join(trimmed))
        for v in variants:
            if len(v) >= 3 and v not in names and v not in _ROLE_WORDS:
                names.append(v)
    return WakeWords(names=names)


class BridgeState:
    """Whether a human is currently on the call alongside the AI, plus the short-lived conversational state around it.
    Shared by the transfer tool (sets it), the agent's turn hook (suppresses replies), the caller-silence watchdog
    (pauses its timers) and the human listener. `clock` is injectable so tests do not need real time."""

    def __init__(
        self,
        *,
        follow_up_s: float = FOLLOW_UP_S,
        check_in_cooldown_s: float = CHECK_IN_COOLDOWN_S,
        hush_s: float = HUSH_S,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._follow_up_s = follow_up_s
        self._check_in_cooldown_s = check_in_cooldown_s
        self._hush_s = hush_s
        self._clock = clock
        self.active = False
        self.human_identity: str | None = None
        self.ai_speaking = False  # kept up to date from the agent's state changes; lets "be quiet" work without the name
        self._reset_conversation()

    def _reset_conversation(self) -> None:
        self._follow_up_armed = False
        self._follow_up_until = 0.0
        self._last_check_in: float | None = None
        self._hushed_until = 0.0
        self.ai_speaking = False

    def activate(self, human_identity: str) -> None:
        self.active = True
        self.human_identity = human_identity
        self._reset_conversation()

    def deactivate(self) -> None:
        self.active = False
        self.human_identity = None
        self._reset_conversation()

    def is_human(self, identity: str | None) -> bool:
        return bool(self.human_identity) and identity == self.human_identity

    # ---- follow-up window: a quick next question needs no name --------------------------------

    def arm_follow_up(self) -> None:
        """Called when the AI answers someone (or checks in). The window opens when the AI FINISHES speaking, so the
        transfer's own introduction, which never calls this, does not make the AI answer the caller's first words to
        the human."""
        if self._follow_up_s > 0:
            self._follow_up_armed = True

    def on_ai_finished_speaking(self, now: float | None = None) -> None:
        if self._follow_up_armed:
            self._follow_up_armed = False
            self._follow_up_until = (self._clock() if now is None else now) + self._follow_up_s

    def follow_up_active(self, now: float | None = None) -> bool:
        return self.active and (self._clock() if now is None else now) < self._follow_up_until

    # ---- hush: the human told the AI to stop and wait -------------------------------------------

    def hush(self, now: float | None = None) -> bool:
        """Start (or extend) the hush. Returns True only when it is NEW, so the caller says "Okay." and cuts the AI's
        speech once, not again for a repeated "Sahos, hold on". A hush also closes the follow-up window."""
        now = self._clock() if now is None else now
        newly = not self.hushed(now)
        self._hushed_until = now + self._hush_s
        self._follow_up_armed = False
        self._follow_up_until = 0.0
        return newly

    def resume(self) -> None:
        self._hushed_until = 0.0

    def hushed(self, now: float | None = None) -> bool:
        return self.active and (self._clock() if now is None else now) < self._hushed_until

    # ---- "Did you need me?" guard ---------------------------------------------------------------

    def check_in_allowed(self, now: float | None = None) -> bool:
        now = self._clock() if now is None else now
        return self._last_check_in is None or now - self._last_check_in >= self._check_in_cooldown_s

    def mark_check_in(self, now: float | None = None) -> None:
        self._last_check_in = self._clock() if now is None else now


def _has_phrase(padded: str, phrases: tuple[str, ...]) -> bool:
    return any(f" {p} " in padded for p in phrases)


def detect_command(text: str | None, wake: WakeWords, *, ai_speaking: bool = False, hushed: bool = False) -> str | None:
    """Is this sentence the human telling the AI to HUSH ("Sahosh, please be silent, I will tell", "Sahos, one second") or,
    while hushed, to RESUME ("Sahos, go ahead")? Commands need the AI's name, except a STRONG word ("be quiet", "shh")
    said while the AI is speaking. A casual "one second" with no name is probably said to the caller, so it does nothing.
    While already hushed a hush phrase is returned again so the caller can extend the timer without a second reply."""
    norm = normalize(text)
    if not norm:
        return None
    padded = f" {norm} "
    short = len(norm.split()) <= _COMMAND_MAX_WORDS
    addressed = wake.classify(text) == ADDRESSED
    if addressed and hushed and _has_phrase(padded, RESUME_PHRASES):
        return RESUME
    if addressed and short and _has_phrase(padded, HUSH_PHRASES):
        return HUSH
    if not hushed and ai_speaking and short and _has_phrase(padded, STRONG_HUSH_PHRASES):
        return HUSH
    return None


def aimed_at_someone_else(text: str | None) -> bool:
    """True when the sentence opens by calling somebody else by name: greetings/fillers, then a word followed by a comma
    ("Okay John, so about the price...", "Hi Maria, one question", "John, can you do a discount?"). A word that is only a
    connector before a comma ("Yes, and the date?") is not a name."""
    for sentence in _SENTENCE_SPLIT.split(text or ""):
        tokens = _tokens(sentence)
        if not tokens:
            continue
        for k, token in enumerate(tokens[:4]):
            if token.comma_after:
                before_ok = all(t.word in _GREETINGS for t in tokens[:k])
                return before_ok and token.word not in _NOT_A_NAME
        return False  # no comma in the opening words: nothing says it is aimed at a named person
    return False


def decide(
    text: str | None,
    wake: WakeWords,
    state: BridgeState,
    is_filler: Callable[[str], bool] | None = None,
    *,
    check_in_enabled: bool = True,
    follow_up_max_words: int = FOLLOW_UP_MAX_WORDS,
    now: float | None = None,
) -> str:
    """What the AI should do with one finished sentence while a bridge is active: ANSWER it, CHECK_IN ("Did you need
    me?") or IGNORE it. The single rule used for the caller's sentences and for the human's."""
    t = (text or "").strip()
    if not t:
        return IGNORE
    kind = wake.classify(t)
    if state.hushed(now):
        # The human asked the AI to wait. Only a sentence clearly spoken TO the AI by name overrides that (for example the
        # caller asking it something); everything weaker stays ignored while hushed.
        if kind == ADDRESSED:
            state.resume()
            return ANSWER
        return IGNORE
    if kind == ADDRESSED:
        return ANSWER
    if (
        state.follow_up_active(now)
        and kind != MENTION
        and not (is_filler is not None and is_filler(t))
        and not aimed_at_someone_else(t)
        and (follow_up_max_words <= 0 or len(normalize(t).split()) <= follow_up_max_words)
    ):
        # A quick follow-up right after an answer. Ignored inside the window: "thanks"/"ok", a sentence that calls someone
        # else by name ("Okay John, ...") and anything too long to be a quick question (that is the caller talking to
        # the human).
        return ANSWER
    if kind == UNCLEAR and check_in_enabled and state.check_in_allowed(now):
        return CHECK_IN
    return IGNORE
