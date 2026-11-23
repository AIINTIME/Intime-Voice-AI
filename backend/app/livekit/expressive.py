"""Expressive voice layer: lets an agent speak with emotion tags / delivery notes (PRD §3.47).

WHY THIS EXISTS: livekit-agents 1.8.2 has a built-in "expressive" pipeline, but it only switches on
for LiveKit's hosted Inference voices (`agent_activity._resolve_expressive_options` requires
`isinstance(tts, inference.TTS)`). This project uses the direct provider plugins with its own API
keys, so that pipeline never activates. We therefore do the three jobs ourselves, reusing LiveKit's
own tested tag tables for the vendors that have them:
  1. tell the LLM which tags it may write (system-prompt block),
  2. convert the tags into the vendor's native syntax just before TTS (a `tts_text_transforms` entry),
  3. keep the tags out of the stored transcript.

Supported voices (verified in the installed plugins / vendor docs):
  * Inworld `inworld-tts-2`  -> LiveKit dialect "inworld": delivery descriptions, [laugh]/[sigh]/..., pauses.
  * Cartesia `cartesia-sonic` -> LiveKit dialect "cartesia": emotion labels, speed, volume, pauses (no laughs).
  * Fish Audio `fish-audio-s2` -> LiveKit dialect "fishaudio": delivery cues like [very empathetic], [sighing], [break].
  * Soniox `soniox-tts`       -> native English bracket tags ([happy], [sighs], [pause] ...), our own helper.
  * ElevenLabs `elevenlabs-v3` (eleven_v3_conversational) and `elevenlabs-v4` (eleven_v4_turbo) -> audio tags in square
    brackets ([sighs], [happy], [short pause] ...), our own helper; the vocabulary is the documented core subset.
  * OpenAI `openai-gpt-4o-mini-tts` -> no tags: a plain-English steering note (`instructions`).
Everything else (OpenAI TTS / HD, Deepgram, Google, Sarvam, ElevenLabs, Inworld 1.5 Max) has no tag
support here: the switch is a no-op for them, the LLM is never taught tags, and a stray tag is stripped
rather than spoken. Tags are only enabled when the agent has no DIFFERENT fallback voice, because a
fallback voice would read another vendor's tags aloud.

FAILS OPEN: any problem returns the text unchanged / the feature off.
"""

from __future__ import annotations

import logging
import re
from collections.abc import AsyncIterable, AsyncIterator, Callable

logger = logging.getLogger("expressive")

# provider id (the Agent Studio dropdown id) -> LiveKit markup dialect key
_LIVEKIT_DIALECTS = {"inworld-tts-2": "inworld", "cartesia-sonic": "cartesia", "fish-audio-s2": "fishaudio"}
SONIOX_ID = "soniox-tts"
ELEVEN_V3_ID = "elevenlabs-v3"
# Eleven v4 Turbo: ElevenLabs documents audio tags for the v4 family; Turbo is not named explicitly, so confirm on a call.
ELEVEN_V4_ID = "elevenlabs-v4"
OPENAI_NOTE_ID = "openai-gpt-4o-mini-tts"

_LIVEKIT_MODES = frozenset(_LIVEKIT_DIALECTS.values())  # modes whose tags LiveKit's tables convert
SUPPORTED_PROVIDERS = frozenset({*_LIVEKIT_DIALECTS, SONIOX_ID, ELEVEN_V3_ID, ELEVEN_V4_ID, OPENAI_NOTE_ID})

DEFAULT_OPENAI_NOTE = (
    "Speak warmly and naturally, like a helpful phone counsellor. Keep a calm, friendly pace, sound "
    "caring and reassuring when the caller is worried, and a little brighter when the news is good."
)

# Soniox's documented English audio tags (docs.soniox.com/tts/concepts/emotion-and-tone). Tags must be
# English; "localized tags are not supported". Kept to a core, safe subset.
SONIOX_TAGS = (
    "happy", "sad", "excited", "calm", "warm", "stern",
    "laughs", "chuckles", "sighs",
    "whispering", "slowly", "quickly",
    "pause", "long pause",
)

# ElevenLabs v3 audio tags (elevenlabs.io/docs: best-practices + text-to-dialogue, read 2026-11-06). The docs call
# the tags "natural-language instructions, not an enum" and "not exhaustive", warn that an unsuitable tag can be
# read as a sound, and say v3 has NO SSML <break> support (use tags/ellipses). We teach and allow only this core,
# documented subset; anything else tag-shaped is dropped rather than risk it being spoken. The docs do not say
# whether tags work in non-English text: verify per language before relying on them.
ELEVEN_TAGS = (
    "happy", "sad", "excited", "curious",
    "whispers", "laughs", "chuckles", "sighs", "exhales",
    "short pause", "long pause",
)

_SPARING = (
    "On a phone call use tags sparingly: usually at most one tag in a turn, and none on very short "
    "replies. Choose the tag that fits the caller's mood (reassuring and calm for a worried caller, "
    "brighter for good news). Keep the words themselves in the caller's language; tag labels stay in "
    "English. These speech tags are the only symbols you may use, and they are never read aloud: do not "
    "mention or explain them."
)

_SONIOX_BLOCK = (
    "You can control how you speak by writing short audio tags in square brackets, placed right before the "
    "words they affect. Use only these tags, written exactly in English:\n"
    "- Tone: [happy] [sad] [excited] [calm] [warm] [stern]\n"
    "- Sounds: [laughs] [chuckles] [sighs]\n"
    "- Delivery: [whispering] [slowly] [quickly]\n"
    "- Pauses: [pause] [long pause]\n"
    "Example: [calm] Aap tension mat lijiye. [pause] [warm] Hum aapke saath hain."
)

_ELEVEN_BLOCK = (
    "You can control how you speak by writing short audio tags in square brackets, placed right before the "
    "words they affect. Use only these tags, written exactly in English:\n"
    "- Tone: [happy] [sad] [excited] [curious]\n"
    "- Sounds: [laughs] [chuckles] [sighs] [exhales] [whispers]\n"
    "- Pauses: [short pause] [long pause]\n"
    "Example: [sighs] Aap tension mat lijiye. [short pause] [happy] Abhi bhi options hain."
)

# mode -> the bracket tags that mode may speak (everything else tag-shaped is dropped)
_BRACKET_VOCAB = {"soniox": SONIOX_TAGS, "elevenlabs": ELEVEN_TAGS}
_ALL_BRACKET_TAGS = frozenset(t for vocab in _BRACKET_VOCAB.values() for t in vocab)

_EXPR_ANY = re.compile(r"</?expr\b[^>]*>")
_EXPR_PARTIAL = re.compile(r"</?expr\b[^>]*$")  # a tag cut off at the very end of the stream
_SONIOX_BRACKET = re.compile(r"\[([A-Za-z][A-Za-z \-]{0,24})\]")
_MULTI_SPACE = re.compile(r"[ \t]{2,}")


# ---------------------------------------------------------------------------------------------
# Mode resolution
# ---------------------------------------------------------------------------------------------
def resolve_mode(agent_row) -> tuple[str | None, str | None]:
    """(mode, skip_reason). mode is one of "inworld", "cartesia", "soniox", "openai_note" or None."""
    if not getattr(agent_row, "expressive_enabled", False):
        return None, None
    primary = getattr(agent_row, "tts_primary_voice", None)
    fallback = getattr(agent_row, "tts_fallback_voice", None)
    if primary not in SUPPORTED_PROVIDERS:
        return None, "provider_unsupported"
    if primary == OPENAI_NOTE_ID:
        return "openai_note", None
    if fallback and fallback != primary:
        return None, "fallback_differs"
    if primary == SONIOX_ID:
        return "soniox", None
    if primary in (ELEVEN_V3_ID, ELEVEN_V4_ID):
        return "elevenlabs", None
    return _LIVEKIT_DIALECTS[primary], None


def openai_note(agent_row) -> str | None:
    """The `instructions` steering note for OpenAI gpt-4o-mini-tts, or None."""
    mode, _ = resolve_mode(agent_row)
    if mode != "openai_note":
        return None
    return (getattr(agent_row, "tts_style_note", None) or "").strip() or DEFAULT_OPENAI_NOTE


def prompt_block(agent_row) -> str | None:
    """The system-prompt text teaching the LLM its tags, or None when nothing should be taught."""
    mode, _ = resolve_mode(agent_row)
    if mode is None or mode == "openai_note":
        return None
    try:
        if mode == "soniox":
            body = _SONIOX_BLOCK
        elif mode == "elevenlabs":
            body = _ELEVEN_BLOCK
        else:
            from livekit.agents.tts import _provider_format as pf

            body = pf.llm_instructions(mode, None)
            if not body:
                return None
            body = "You can control how you speak using the following formatting tags.\n\n" + body
        return f"{body}\n\n{_SPARING}"
    except Exception:
        logger.exception("EXPRESSIVE_PROMPT_BLOCK_FAILED")
        return None


def apply_to_prompt(system_prompt: str, agent_row) -> str:
    block = prompt_block(agent_row)
    if not block:
        return system_prompt
    return f"{system_prompt}\n\nExpressive voice (follow these instructions):\n{block}"


# ---------------------------------------------------------------------------------------------
# Text clean-up
# ---------------------------------------------------------------------------------------------
def _tidy(text: str) -> str:
    return _MULTI_SPACE.sub(" ", text)


def _bracket_filter(text: str, vocab: tuple[str, ...]) -> str:
    """Keep this vendor's known tags, drop any other tag-shaped [label] so an invented one is never spoken."""

    def _one(m: re.Match) -> str:
        return m.group(0) if m.group(1).strip().lower() in vocab else ""

    return _SONIOX_BRACKET.sub(_one, text)


def to_speech_text(text: str, mode: str | None) -> str:
    """Convert a chunk of LLM text into what the TTS should receive for this mode."""
    try:
        if mode in _LIVEKIT_MODES:
            from livekit.agents.tts import _provider_format as pf

            text = pf.convert_markup(mode, pf.normalize_markup(mode, text))
        elif mode in _BRACKET_VOCAB:
            text = _bracket_filter(text, _BRACKET_VOCAB[mode])
        text = _EXPR_PARTIAL.sub("", _EXPR_ANY.sub("", text))  # a leftover framework tag is never read aloud
        return _tidy(text)
    except Exception:
        logger.exception("EXPRESSIVE_CONVERT_FAILED — speaking the text with tags removed")
        return _EXPR_PARTIAL.sub("", _EXPR_ANY.sub("", text))


def clean_transcript(text: str) -> str:
    """Assistant text for the stored transcript: no tags of any vendor."""
    if not text or ("<" not in text and "[" not in text):
        return text
    try:
        if "<" in text:
            from livekit.agents.tts import _provider_format as pf

            text = pf.split_all_markup(text)[0]
        text = _SONIOX_BRACKET.sub(lambda m: "" if m.group(1).strip().lower() in _ALL_BRACKET_TAGS else m.group(0), text)
        return _tidy(text).strip()
    except Exception:
        return _EXPR_PARTIAL.sub("", _EXPR_ANY.sub("", text))


# ---------------------------------------------------------------------------------------------
# Streaming transform for AgentSession(tts_text_transforms=[...])
# ---------------------------------------------------------------------------------------------
_MAX_HELD = 240


def _split_open_tag(buffer: str, openers: tuple[tuple[str, str], ...]) -> tuple[str, str]:
    """(safe, held): hold back a trailing, not-yet-closed tag so it is converted whole."""
    cut = len(buffer)
    for open_ch, close_ch in openers:
        i = buffer.rfind(open_ch)
        if i != -1 and close_ch not in buffer[i:] and len(buffer) - i <= _MAX_HELD:
            cut = min(cut, i)
    return buffer[:cut], buffer[cut:]


def make_expressive_transform(mode: str | None) -> Callable[[AsyncIterable[str]], AsyncIterator[str]]:
    """A `tts_text_transforms` entry. Tags can be split across LLM chunks, so a trailing unclosed tag
    is held until it closes (bounded). With mode None it only strips stray framework tags."""
    openers: tuple[tuple[str, str], ...] = (("<", ">"),) + ((("[", "]"),) if mode in _BRACKET_VOCAB else ())

    async def transform(text: AsyncIterable[str]) -> AsyncIterator[str]:
        buffer = ""
        async for chunk in text:
            buffer += chunk
            safe, held = _split_open_tag(buffer, openers)
            if safe:
                yield to_speech_text(safe, mode)
            buffer = held
        if buffer:
            yield to_speech_text(buffer, mode)

    return transform
