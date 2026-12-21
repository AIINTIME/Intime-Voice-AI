"""Turns an agent's saved STT language into the value each speech-to-text vendor really accepts.

Why this exists: the Agent Builder saves a display label ("English (India)") for the Primary language and a
short code ("hi", "unknown") for the Fallback language. The vendors want different things: Sarvam only takes
"xx-IN" codes, Cartesia and ElevenLabs take a bare ISO code, Deepgram takes its own list, Smallest "pulse-2" takes
English only. Sending the saved text unchanged made the Sarvam plugin raise
("language english (india) is not supported for model saaras:v3") and the whole call died at build time.

The rule: a language we cannot map is NEVER sent as it is. The call starts, with no language (the vendor decides)
or, for Sarvam, with its own "unknown" (auto detect). One log line says so.

Codes come from each vendor's own documentation and the installed livekit-plugins 1.8.2 (checked 2026-12-21). A row
the vendor does not list is left out on purpose. Anything marked [TO CONFIRM] in the PRD still needs one real call.

Three kinds of input:
  - unset (None or empty): behave as before this change (the old per-vendor default), so no existing agent changes.
  - automatic ("unknown", "auto", "multi"): the vendor's automatic-detection value, see AUTO below.
  - a language (label, short code or long code): looked up in the vendor's table.
"""

import logging
import re

logger = logging.getLogger("livekit_stt_language")

# Canonical keys: a base ISO code ("hi"), "en-IN" / "en-US" for the two English variants, and "hinglish".
_LABELS = {
    "english (india)": "en-IN",
    "english (us)": "en-US",
    "hindi": "hi",
    "hinglish (code-switched)": "hinglish",
    "hinglish": "hinglish",
}
_AUTO_WORDS = {"unknown", "auto", "multi", "automatic", "auto-detect", "unknown (auto-detect)"}
_BASE = {"en", "hi", "bn", "mr", "ta", "te", "kn", "ml", "gu", "pa", "or", "as", "ur", "ar", "es", "fr", "de"}
_ALIASES = {"od": "or", "ori": "or", "oriya": "or", "odia": "or"}

UNSET = "unset"
AUTO = "auto"


def canonical(raw: str | None) -> str | None:
    """UNSET, AUTO, a canonical language key, or None when the text is not a language we know."""
    if raw is None or not str(raw).strip():
        return UNSET
    text = re.sub(r"\s+", " ", str(raw).strip().lower())
    if text in _AUTO_WORDS:
        return AUTO
    if text in _LABELS:
        return _LABELS[text]
    # LiveKit already understands names ("hindi"), 3-letter codes ("hin") and "hi_IN" forms; reuse it.
    try:
        from livekit.agents.language import LanguageCode

        code = str(LanguageCode(text))
    except Exception:
        code = text.replace("_", "-")
    if code in ("en-IN", "en-US"):
        return code
    base = _ALIASES.get(code.split("-")[0].lower(), code.split("-")[0].lower())
    return base if base in _BASE else None


# Per vendor: canonical key -> the value to send. A key that is missing means "not supported": send nothing.
def _base_table(*langs: str) -> dict[str, str]:
    table = {lang: lang for lang in langs}
    table["en-IN"] = table["en-US"] = "en"
    table["hinglish"] = "hi"
    return table


_ALL = ("en", "hi", "bn", "mr", "ta", "te", "kn", "ml", "gu", "pa", "or", "as", "ur", "ar", "es", "fr", "de")

_SARVAM = {
    "en": "en-IN", "en-IN": "en-IN", "en-US": "en-IN", "hi": "hi-IN", "hinglish": "hi-IN", "bn": "bn-IN",
    "mr": "mr-IN", "ta": "ta-IN", "te": "te-IN", "kn": "kn-IN", "ml": "ml-IN", "gu": "gu-IN", "pa": "pa-IN",
    "or": "od-IN", "as": "as-IN", "ur": "ur-IN",
}
_DEEPGRAM = {**_base_table(*_ALL), "en-IN": "en-IN", "en-US": "en-US", "hinglish": "multi"}
_CARTESIA_WHISPER = _base_table(*(lang for lang in _ALL if lang != "or"))
_ELEVENLABS = _base_table(*_ALL)
_OPENAI = _base_table(*(lang for lang in _ALL if lang != "or"))  # Whisper has no Odia; other GPT models [TO CONFIRM]
_INWORLD = _base_table("en", "hi", "ar", "es", "fr", "de")
_SMALLEST_PULSE = _base_table("en", "hi", "bn", "mr", "ta", "te", "kn", "ml", "gu", "or", "es", "fr", "de")
_SMALLEST_PULSE_2 = {"en": "en", "en-IN": "en", "en-US": "en"}

# The value for "automatic" on each vendor. None = send nothing (the vendor detects the language itself).
_AUTO = {
    "sarvam-saaras-v3": "unknown",
    "deepgram-nova-3": "multi",
}

# What an unset language meant before this change, per vendor (None = nothing sent, the plugin default applies).
_UNSET = {
    "sarvam-saaras-v3": "en-IN",
}


def _table_for(provider_id: str, model_code: str | None) -> dict[str, str] | None:
    model = (model_code or "").lower()
    if provider_id == "sarvam-saaras-v3":
        return _SARVAM
    if provider_id == "deepgram-nova-3":
        return _DEEPGRAM
    if provider_id == "cartesia-ink-whisper":
        return _CARTESIA_WHISPER
    if provider_id == "cartesia-ink-2":
        return {}  # ink-2 detects the language itself and sends no language on the wire
    if provider_id == "elevenlabs-scribe":
        return _ELEVENLABS
    if provider_id.startswith("openai-"):
        return _OPENAI
    if provider_id == "inworld-stt-1":
        return _INWORLD
    if provider_id == "smallest-pulse":
        return _SMALLEST_PULSE_2 if model.startswith("pulse-2") else _SMALLEST_PULSE
    return None


def safe_default(provider_id: str) -> str | None:
    """The value that cannot fail on this vendor: Sarvam's own auto detect, nothing for the rest."""
    return "unknown" if provider_id == "sarvam-saaras-v3" else None


def resolve(provider_id: str, model_code: str | None, raw: str | None) -> str | None:
    """The language value to hand to this vendor's plugin, or None to send none. Never raises."""
    try:
        key = canonical(raw)
        if key == UNSET:
            return _UNSET.get(provider_id)
        if key == AUTO:
            return _AUTO.get(provider_id)
        table = _table_for(provider_id, model_code)
        if table is None:
            return None  # a vendor this module does not cover (for example Soniox): leave it as it was
        value = table.get(key) if key else None
        if value is None:
            logger.warning(
                "STT_LANGUAGE_FALLBACK provider=%s model=%s saved=%r: not supported, using %s",
                provider_id, model_code, raw, "auto detect" if safe_default(provider_id) else "no language",
            )
            return safe_default(provider_id)
        return value
    except Exception:
        logger.exception("STT_LANGUAGE_RESOLVE_FAILED provider=%s saved=%r", provider_id, raw)
        return safe_default(provider_id)
