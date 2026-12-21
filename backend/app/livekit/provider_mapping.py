"""Maps this platform's own LLM/STT/TTS provider ids (app/providers/{llm,stt,tts}/registry.py) to
constructed LiveKit Agents plugin instances, so a LiveKit AgentSession can be built from exactly
the same per-agent config the "custom" engine already reads — no second provider-selection UI, no
second source of truth for which model an agent uses.

Every constructor kwarg and class name below was confirmed by introspecting the real, installed
`livekit-plugins-*` packages (pip install + `inspect.signature`) — not assumed from documentation,
per this project's live-verification standard. What that verification pass found, concretely:

- Every LiveKit model string used here is the same literal string this project's own adapters
  already send to that vendor's real API (see app/providers/{llm,stt,tts}/registry.py) — e.g.
  "claude-sonnet-5" and "gemini-flash-latest" are passed through unchanged, since those are
  already the real upstream model ids/aliases this project's adapters use directly.
- Anthropic, Cartesia, Deepgram, ElevenLabs, and Inworld each only ship ONE of LLM/STT/TTS in
  their LiveKit plugin (e.g. no anthropic.STT/TTS, no cartesia.LLM) — matches how this project
  already only uses each of those vendors for the categories it has adapters for.
- Soniox genuinely HAS both an STT and a TTS plugin (`soniox.STT`, `soniox.TTS`) — this contradicts
  the original migration spec's assumption that Soniox TTS has no LiveKit plugin. It is mapped
  below like every other vendor.
- Smallest AI (STT "pulse") has NO LiveKit plugin on PyPI at all (`livekit-plugins-smallest` does
  not exist) — confirmed by a direct PyPI lookup, not guessed. `smallest-pulse` is genuinely
  unmapped; an agent using it as STT must stay on the "custom" engine.
- OpenRouter has no dedicated LiveKit plugin either, matching the spec's own note — routed through
  `openai.LLM` with `base_url` pointed at OpenRouter, the same OpenAI-compatible-endpoint pattern
  this project's own `OpenAILLM` adapter already uses for both Groq and OpenRouter.

NONE of this has been exercised against a real LiveKit room/call yet (see
app/services/livekit_dispatch.py's docstring) — only verified at the "does it import and construct
without raising" level, which is as far as verification can go without live LiveKit/SIP credentials.
"""

import dataclasses
import logging

from livekit.agents import llm as lk_llm
from livekit.agents import stt as lk_stt
from livekit.agents import tts as lk_tts
from app.livekit import elevenlabs_compat, model_router, stt_language
from app.providers.tts import models
from livekit.plugins import anthropic, cartesia, deepgram, elevenlabs, fishaudio, google, inworld, openai, sarvam, silero, soniox

from app.config import settings
from app.services.llm_resolver import ResolvedLLM, deepseek_protocol
from app.services.speech_resolver import ResolvedSpeech

logger = logging.getLogger("livekit_provider_mapping")


class UnmappedProvider(Exception):
    """Raised when an agent's stored provider id has no LiveKit Agents plugin equivalent. The
    caller (agent_session.py) should treat this as "this agent can't run on the livekit engine
    yet" rather than silently falling back to some default voice/model."""

    def __init__(self, category: str, provider_id: str):
        super().__init__(f"No LiveKit plugin mapping for {category} provider {provider_id!r}")


def _openai_llm_kwargs(temperature: float | None, max_tokens: int | None) -> dict:
    # Confirmed via inspect.signature(openai.LLM.__init__) on the real, installed package: this
    # class's kwarg is max_completion_tokens, not max_tokens.
    kwargs: dict = {}
    if temperature is not None:
        kwargs["temperature"] = temperature
    if max_tokens is not None:
        kwargs["max_completion_tokens"] = max_tokens
    return kwargs


def _deepseek_llm_kwargs(temperature: float | None, max_tokens: int | None) -> dict:
    # DeepSeek's chat API validates `max_tokens` but ignores `max_completion_tokens` (checked on the real API: an invalid value for the
    # first is refused with 422, for the second it is treated like an unknown field). The plugin's own max_completion_tokens option would
    # therefore leave the agent's "Max output tokens" unenforced, so the limit goes in the request body as `max_tokens` instead.
    kwargs: dict = {}
    if temperature is not None:
        kwargs["temperature"] = temperature
    if max_tokens is not None:
        kwargs["extra_body"] = {"max_tokens": max_tokens}
    return kwargs


def _anthropic_llm_kwargs(temperature: float | None, max_tokens: int | None, prompt_cache: bool = False) -> dict:
    kwargs: dict = {}
    if temperature is not None:
        kwargs["temperature"] = temperature
    if max_tokens is not None:
        kwargs["max_tokens"] = max_tokens
    if prompt_cache:
        # Confirmed in the installed livekit-plugins-anthropic: "ephemeral" marks the system prompt, the tools and the chat
        # history for Anthropic's prompt cache. Claude does not cache anything without this.
        kwargs["caching"] = "ephemeral"
    return kwargs


def _google_llm_kwargs(temperature: float | None, max_tokens: int | None) -> dict:
    # google.LLM's kwarg is max_output_tokens, confirmed the same way as openai's above.
    kwargs: dict = {}
    if temperature is not None:
        kwargs["temperature"] = temperature
    if max_tokens is not None:
        kwargs["max_output_tokens"] = max_tokens
    return kwargs


def _build_llm_leaf(
    llm: ResolvedLLM, *, temperature: float | None = None, max_tokens: int | None = None, prompt_cache: bool = False
) -> lk_llm.LLM:
    """One LiveKit LLM for a model resolved from the Super Admin's registry (app/services/llm_resolver.py). The model name, the endpoint
    and the API key all come from `llm`; nothing is read from the server's own provider keys.

    `prompt_cache` only matters for Claude (see _anthropic_llm_kwargs). It is passed ONLY when true, so callers and test doubles that do
    not know about it keep working."""
    code = llm.provider_code
    url = {"base_url": llm.base_url} if llm.base_url else {}
    if code in ("openai", "groq", "openrouter"):
        if code != "openai" and not llm.base_url:
            raise UnmappedProvider("llm", f"{code} (no endpoint URL stored for the model)")
        return openai.LLM(model=llm.model_code, api_key=llm.api_key, **url, **_openai_llm_kwargs(temperature, max_tokens))
    if code == "deepseek":
        # Two protocols at two URLs; the stored URL says which. No prompt caching on the Anthropic-style endpoint: it is a Claude feature.
        if not llm.base_url:
            raise UnmappedProvider("llm", "deepseek (no endpoint URL stored for the model)")
        if deepseek_protocol(llm.base_url) == "anthropic":
            return anthropic.LLM(model=llm.model_code, api_key=llm.api_key, **url, **_anthropic_llm_kwargs(temperature, max_tokens))
        return openai.LLM(model=llm.model_code, api_key=llm.api_key, **url, **_deepseek_llm_kwargs(temperature, max_tokens))
    if code == "anthropic":
        return anthropic.LLM(
            model=llm.model_code, api_key=llm.api_key, **url, **_anthropic_llm_kwargs(temperature, max_tokens, prompt_cache)
        )
    if code == "google":  # the Google plugin has no endpoint option: it uses its own, which is the stored one
        return google.LLM(model=llm.model_code, api_key=llm.api_key, **_google_llm_kwargs(temperature, max_tokens))
    raise UnmappedProvider("llm", code)


# "Strict language" (Agent Builder's STT tab) only forces detect_language=False (or elevenlabs'
# include_language_detection=False) on vendors whose plugin actually has that concept (confirmed
# via inspect.signature on the real installed packages) — cartesia/inworld/soniox/sarvam have no
# such flag at all, so the toggle is a no-op for those (nothing to disable). Left unset (not
# explicitly True) when not strict, so a vendor's own default behavior is preserved for anyone
# who's never touched this toggle.
#
# STT and TTS models come from the Super Admin's registry (app/services/speech_resolver.py). `speech.version_code` picks the vendor
# branch (the tuning below is vendor specific and stays here), `speech.api_key` is the key stored for the provider and
# `speech.model_code` is the vendor's model name. Nothing is read from the server's own provider keys. `_model` keeps the name this
# branch always used only for a row the Super Admin marks "no model provided".
def _model(speech: ResolvedSpeech, default: str) -> str:
    return speech.model_code or default


def _build_stt_leaf(speech: ResolvedSpeech, language: str | None, *, strict: bool = False, mode: str | None = None) -> lk_stt.STT:
    """Builds one STT leg (Primary or Fallback). `language` is whatever the agent saved: a label such as
    "English (India)", a short code, "unknown" or nothing. It is converted to the value this vendor accepts first
    (app/livekit/stt_language.py), so a saved language can no longer stop the call from starting."""
    resolved = stt_language.resolve(speech.version_code, speech.model_code, language)
    try:
        return _build_stt_leaf_raw(speech, resolved, strict=strict, mode=mode)
    except ValueError as exc:
        safe = stt_language.safe_default(speech.version_code)
        if "language" not in str(exc).lower() or resolved == safe:
            raise
        logger.warning(
            "STT_LANGUAGE_REJECTED provider=%s saved=%r sent=%r: %s. Retrying with %s",
            speech.version_code, language, resolved, exc, "auto detect" if safe else "no language",
        )
        return _build_stt_leaf_raw(speech, safe, strict=strict, mode=mode)


def _build_stt_leaf_raw(speech: ResolvedSpeech, language: str | None, *, strict: bool = False, mode: str | None = None) -> lk_stt.STT:
    provider_id, key = speech.version_code, speech.api_key
    if provider_id == "sarvam-saaras-v3":
        kwargs = {"model": _model(speech, "saaras:v3"), "language": language or "en-IN", "api_key": key}
        # Real, confirmed parameter (installed livekit-plugins-sarvam==1.8.2, inspected directly):
        # sarvam.STT.__init__'s `mode: SarvamSTTModes | str = "transcribe"`, where
        # `SarvamSTTModes = Literal["transcribe", "translate", "verbatim", "translit",
        # "codemix"]` — an exact match for the Agent Builder's own STT Fallback Mode dropdown
        # (frontend stt-tab.tsx), confirming that field was built specifically for Sarvam's real
        # API. Only passed when set, so the vendor's own "transcribe" default still applies
        # otherwise. `mode` is only ever meaningful here, not for any other vendor in this
        # function — no other plugin construction below accepts anything resembling it.
        if mode:
            kwargs["mode"] = mode
        return sarvam.STT(**kwargs)
    if provider_id == "openai-gpt-4o-transcribe":
        return openai.STT(model=_model(speech, "gpt-4o-transcribe"), api_key=key, **_openai_stt_kwargs(language, strict))
    if provider_id == "openai-mini-transcribe":
        return openai.STT(model=_model(speech, "gpt-4o-mini-transcribe"), api_key=key, **_openai_stt_kwargs(language, strict))
    if provider_id == "openai-gpt-transcribe":
        return openai.STT(model=_model(speech, "gpt-transcribe"), api_key=key, **_openai_stt_kwargs(language, strict))
    if provider_id == "openai-whisper-1":
        return openai.STT(model=_model(speech, "whisper-1"), api_key=key, **_openai_stt_kwargs(language, strict))
    if provider_id == "inworld-stt-1":
        kwargs = {"api_key": key}
        if language:
            kwargs["language"] = language
        return inworld.STT(**kwargs)
    if provider_id == "deepgram-nova-3":
        kwargs = {"model": _model(speech, "nova-3"), "api_key": key}
        if language:
            kwargs["language"] = language
        if strict:
            kwargs["detect_language"] = False
        return deepgram.STT(**kwargs)
    if provider_id == "cartesia-ink-whisper":
        kwargs = {"model": _model(speech, "ink-whisper"), "api_key": key}
        if language:
            kwargs["language"] = language
        return cartesia.STT(**kwargs)
    if provider_id == "cartesia-ink-2":
        kwargs = {"model": _model(speech, "ink-2"), "api_key": key}
        if language:
            kwargs["language"] = language
        return cartesia.STT(**kwargs)
    if provider_id == "elevenlabs-scribe":
        kwargs = {"api_key": key}
        if language:
            kwargs["language_code"] = language
        if strict:
            kwargs["include_language_detection"] = False
        return elevenlabs.STT(**kwargs)
    if provider_id == "soniox-realtime":
        # soniox.STT takes a single `params: STTOptions | None` object rather than top-level
        # kwargs (confirmed via inspect.signature) — no language override wired here since that
        # would mean constructing soniox's own STTOptions type, out of scope for this pass.
        return soniox.STT(api_key=key)
    if provider_id == "smallest-pulse":
        # No official livekit-plugins-* package exists for Smallest AI (confirmed via PyPI
        # lookup) — smallest_stt.py is this project's own plugin, written directly against the
        # real, installed livekit-agents==1.8.2 stt.STT/stt.SpeechStream interfaces (confirmed
        # via package introspection, not guessed — see that file's own docstring).
        from app.livekit.smallest_stt import STT as SmallestSTT

        return SmallestSTT(api_key=key, model=_model(speech, "pulse"), language=language or "en")
    # google-stt is not in the Super Admin's registry, and the Google plugin has no API key option: it cannot be resolved here.
    raise UnmappedProvider("stt", provider_id)


def _openai_stt_kwargs(language: str | None, strict: bool) -> dict:
    kwargs: dict = {}
    if language:
        kwargs["language"] = language
    if strict:
        kwargs["detect_language"] = False
    return kwargs


class _TTSTuning:
    """Advanced TTS tuning knobs from the Agent Builder's Voice & Models tab. Support for each
    varies by vendor — confirmed per-class via inspect.signature() on the real installed
    livekit-plugins-* packages, not assumed. Every field here is optional; a vendor whose plugin
    class has no matching kwarg simply never has it set (its own default applies), rather than
    raising or silently no-op'ing something the caller thinks took effect."""

    def __init__(
        self,
        speaking_rate: float | None = None,
        temperature: float | None = None,
        emotions: list[str] | None = None,
        language: str | None = None,
        instructions: str | None = None,
    ):
        self.speaking_rate = speaking_rate
        self.temperature = temperature
        self.emotions = emotions
        self.language = language
        # Plain-English delivery note, only used by OpenAI gpt-4o-mini-tts (its `instructions` kwarg).
        self.instructions = instructions


def _build_tts_leaf(speech: ResolvedSpeech, voice_id: str | None, tuning: _TTSTuning | None = None) -> lk_tts.TTS:
    tuning = tuning or _TTSTuning()
    provider_id, key = speech.version_code, speech.api_key
    if provider_id == "openai-tts":
        kwargs = {"model": _model(speech, models.OPENAI_TTS_MODEL), "voice": voice_id or "ash", "api_key": key}
        if tuning.speaking_rate is not None:
            kwargs["speed"] = tuning.speaking_rate
        return openai.TTS(**kwargs)
    if provider_id == "openai-gpt-4o-mini-tts":
        kwargs = {"model": _model(speech, models.OPENAI_MINI_TTS_MODEL), "voice": voice_id or "ash", "api_key": key}
        if tuning.speaking_rate is not None:
            kwargs["speed"] = tuning.speaking_rate
        if tuning.instructions:
            kwargs["instructions"] = tuning.instructions
        return openai.TTS(**kwargs)
    if provider_id == "openai-tts-hd":
        kwargs = {"model": _model(speech, models.OPENAI_TTS_HD_MODEL), "voice": voice_id or "ash", "api_key": key}
        if tuning.speaking_rate is not None:
            kwargs["speed"] = tuning.speaking_rate
        return openai.TTS(**kwargs)
    if provider_id == "elevenlabs":
        # elevenlabs.TTS has no speaking-rate/temperature/emotion kwarg at all (confirmed via
        # inspect.signature) — those only take effect through voice_settings, a per-voice object
        # this project doesn't currently expose a UI for; language is supported and applied.
        kwargs = {"model": _model(speech, models.ELEVENLABS_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice_id"] = voice_id
        if tuning.language:
            kwargs["language"] = tuning.language
        return elevenlabs.TTS(**kwargs)
    if provider_id == "elevenlabs-v3":
        # eleven_v3_conversational goes through ElevenLabs' text-to-dialogue API, which ignores speed,
        # language normalization and most voice settings (the plugin warns), so only the model, key and
        # voice are passed. Expression comes from audio tags in the text (app/livekit/expressive.py).
        kwargs = {"model": _model(speech, models.ELEVENLABS_V3_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice_id"] = voice_id
        return elevenlabs.TTS(**kwargs)
    if provider_id == "elevenlabs-v4":
        # eleven_v4_turbo is ElevenLabs' real-time v4 (about 100 ms), also synthesized through the text-to-dialogue API,
        # so the same rules as v3 apply: only the model, key and voice are passed. The pinned plugin only knows v3
        # models, so make sure v4 is routed to that API too (no-op when the plugin already does).
        elevenlabs_compat.ensure_v4_dialogue_routing()
        kwargs = {"model": _model(speech, models.ELEVENLABS_V4_TURBO_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice_id"] = voice_id
        return elevenlabs.TTS(**kwargs)
    if provider_id == "cartesia-sonic":
        kwargs = {"model": _model(speech, models.CARTESIA_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice"] = voice_id
        if tuning.speaking_rate is not None:
            kwargs["speed"] = tuning.speaking_rate
        if tuning.emotions:
            kwargs["emotion"] = tuning.emotions
        if tuning.language:
            kwargs["language"] = tuning.language
        return cartesia.TTS(**kwargs)
    if provider_id == "inworld-tts-1":
        kwargs = {"model": _model(speech, models.INWORLD_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice"] = voice_id
        if tuning.speaking_rate is not None:
            kwargs["speaking_rate"] = tuning.speaking_rate
        if tuning.temperature is not None:
            kwargs["temperature"] = tuning.temperature
        if tuning.language:
            kwargs["language"] = tuning.language
        return inworld.TTS(**kwargs)
    if provider_id == "inworld-tts-2":
        # inworld-tts-2 ignores `temperature` (the plugin documents it as 1.5-Max-only), so it is not passed.
        kwargs = {"model": _model(speech, models.INWORLD_TTS2_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice"] = voice_id
        if tuning.speaking_rate is not None:
            kwargs["speaking_rate"] = tuning.speaking_rate
        if tuning.language:
            kwargs["language"] = tuning.language
        return inworld.TTS(**kwargs)
    if provider_id == "deepgram-aura":
        # deepgram.TTS has no speaking-rate/temperature/emotion/language kwarg at all (confirmed
        # via inspect.signature) — Aura voices don't expose these controls in this plugin version.
        # The Aura voice is the model name in Deepgram's API: the agent's voice wins over the registry's model name.
        return deepgram.TTS(model=voice_id or _model(speech, "aura-2-thalia-en"), api_key=key)
    if provider_id == "sarvam-bulbul":
        kwargs = {"model": _model(speech, models.SARVAM_MODEL), "speaker": voice_id, "api_key": key}
        if tuning.speaking_rate is not None:
            kwargs["pace"] = tuning.speaking_rate  # sarvam's own name for this concept
        if tuning.temperature is not None:
            kwargs["temperature"] = tuning.temperature
        if tuning.language:
            kwargs["target_language_code"] = tuning.language
        return sarvam.TTS(**kwargs)
    if provider_id == "sarvam-bulbul-v4":
        # Bulbul v4 Flash: style lives in the voice id (<name>_<lang>_<style>) and the language is implied
        # by it. Per Sarvam's own migration table `temperature` is ignored on v4, so it is not passed; the
        # installed plugin also leaves pitch/loudness/dict_id out for any model but v2/v3.
        from app.providers.tts import sarvam_v4_voices

        speaker = voice_id or sarvam_v4_voices.DEFAULT_V4_SPEAKER
        kwargs = {
            "model": _model(speech, models.SARVAM_V4_MODEL),
            "speaker": speaker,
            "api_key": key,
            "target_language_code": sarvam_v4_voices.language_code_for_voice(speaker, tuning.language),
        }
        if tuning.speaking_rate is not None:
            kwargs["pace"] = tuning.speaking_rate
        return sarvam.TTS(**kwargs)
    if provider_id == "fish-audio-s2":
        # Fish plugin streams over wss://api.fish.audio/v1/tts/live. `temperature` is deliberately not passed:
        # the agent-level slider is 0-2 for other vendors while Fish's is 0-1 (plugin default 0.7). Expression
        # comes from free-form [bracket] cues written by the LLM (app/livekit/expressive.py).
        # Not in the Super Admin's registry today, so it only resolves if the Super Admin adds it.
        kwargs = {"model": _model(speech, models.FISH_MODEL), "api_key": key, "latency_mode": "balanced"}
        if voice_id:
            kwargs["voice_id"] = voice_id
        if tuning.speaking_rate is not None:
            kwargs["speed"] = tuning.speaking_rate
        return fishaudio.TTS(**kwargs)
    if provider_id == "soniox-tts":
        kwargs = {"model": _model(speech, models.SONIOX_MODEL), "api_key": key}
        if voice_id:
            kwargs["voice"] = voice_id
        if tuning.speaking_rate is not None:
            kwargs["speed"] = tuning.speaking_rate
        if tuning.language:
            kwargs["language"] = tuning.language
        return soniox.TTS(**kwargs)
    # google-tts is not in the Super Admin's registry, and the Google plugin has no API key option: it cannot be resolved here.
    raise UnmappedProvider("tts", provider_id)


# Blended routing (app/livekit/model_router.py): the light model of the SAME family as the agent's chosen model. The chosen
# model itself is always the "standard" tier, so with routing off, or in shadow mode, nothing changes for callers.
# A chosen model that is already the lightest of its family (gpt-4o-mini, haiku, gpt-oss-20b) has no entry: there is
# nothing lighter to route to. Gemini and OpenRouter take their light model from settings (see _build_light_leaf).
_LIGHT_TIER_FOR = {
    "gpt-4o": "gpt-4o-mini",
    "claude-sonnet-5": "claude-haiku-4-5-20251001",
    "claude-opus-5": "claude-sonnet-5",
    "openai/gpt-oss-120b": "openai/gpt-oss-20b",
}


def _prompt_cache_kwargs(role: str, mode: str, primary_id: str) -> dict:  # primary_id: the agent's model_code
    """{"prompt_cache": True} when Claude prompt caching should be switched on for the model in this role, else {}.

    role "primary": the agent's own model. It serves every turn unless blended routing is "on" and a lighter model exists to
        serve most of them; then it is cached only when settings.llm_prompt_cache_scope is "all".
    role "light": the routing light model. It serves most turns, so it is always cached when caching is on.
    role "fallback": a model that only runs when another one failed. Cached only for scope "all".
    Nothing is passed when caching is off, so the default build is exactly what it was before."""
    if not settings.llm_prompt_cache_enabled:
        return {}
    scope = settings.llm_prompt_cache_scope
    if role == "light":
        wanted = True
    elif role == "primary":
        wanted = mode != "on" or scope == "all" or primary_id not in _LIGHT_TIER_FOR
    else:
        wanted = scope == "all"
    return {"prompt_cache": True} if wanted else {}


def _build_light_leaf(primary: ResolvedLLM, *, temperature: float | None, max_tokens: int | None) -> lk_llm.LLM | None:
    """The light-tier model for this agent's family, or None when the family has none configured. It runs on the same provider, URL and
    key as the agent's own model: only the model name differs."""
    if primary.provider_code == "google":
        if not settings.gemini_light_model:
            return None
        return _build_llm_leaf(
            dataclasses.replace(primary, model_code=settings.gemini_light_model), temperature=temperature, max_tokens=max_tokens
        )
    if primary.provider_code == "openrouter":
        if not settings.openrouter_light_model:
            return None
        return _build_llm_leaf(
            dataclasses.replace(primary, model_code=settings.openrouter_light_model), temperature=temperature, max_tokens=max_tokens
        )
    light_code = _LIGHT_TIER_FOR.get(primary.model_code)
    if light_code is None:
        return None
    return _build_llm_leaf(
        dataclasses.replace(primary, model_code=light_code),
        temperature=temperature,
        max_tokens=max_tokens,
        **_prompt_cache_kwargs("light", "on", primary.model_code),
    )


def effective_routing_mode(mode: str | None) -> str:
    """The mode that is really used: the agent's setting, unless the master switch is off or the value is unknown."""
    if not settings.llm_routing_enabled or mode not in model_router.MODES:
        return "off"
    return mode


def _wrap_with_routing(
    primary_llm: ResolvedLLM,
    primary: lk_llm.LLM,
    *,
    mode: str,
    agent_id: object,
    temperature: float | None,
    max_tokens: int | None,
    escalation: object = None,
) -> lk_llm.LLM:
    light: lk_llm.LLM | None = None
    try:
        light = _build_light_leaf(primary_llm, temperature=temperature, max_tokens=max_tokens)
        if light is not None:
            # a light call that fails (wrong model name, quota) falls back to the agent's own model: a SEPARATE instance of
            # it, so the same object is not wired to two adapters (its metrics would be counted twice)
            light = lk_llm.FallbackAdapter(
                [
                    light,
                    _build_llm_leaf(
                        primary_llm,
                        temperature=temperature,
                        max_tokens=max_tokens,
                        **_prompt_cache_kwargs("fallback", mode, primary_llm.model_code),
                    ),
                ]
            )
    except Exception:
        logger.exception("[agent=%s] LIVEKIT_ROUTE_LIGHT_UNAVAILABLE primary=%s", agent_id, primary_llm.model_code)
        light = None
    if light is None:
        logger.info("[agent=%s] LIVEKIT_ROUTE_NO_LIGHT_MODEL primary=%s: turns are classified and logged only", agent_id, primary_llm.model_code)
    return model_router.RoutingLLM(
        standard=primary,
        light=light,
        mode=mode,
        agent_id=agent_id,
        light_max_words=settings.llm_routing_light_max_words,
        escalation=escalation,
    )


def build_llm(
    primary_llm: ResolvedLLM | None,
    fallback_llm: ResolvedLLM | None,
    *,
    temperature: float | None = None,
    max_tokens: int | None = None,
    fallback_temperature: float | None = None,
    fallback_max_tokens: int | None = None,
    routing_mode: str | None = "off",
    agent_id: object = None,
    escalation: object = None,
) -> lk_llm.LLM:
    """The agent's LLM from the two models resolved for it (llm_resolver.resolve_llm_for_tenant). The primary is required: with none, the call
    cannot start (UnmappedProvider). A fallback that cannot be built leaves the agent on the primary alone."""
    if primary_llm is None:
        raise UnmappedProvider("llm", "<none configured>")
    mode = effective_routing_mode(routing_mode)
    primary = _build_llm_leaf(
        primary_llm, temperature=temperature, max_tokens=max_tokens, **_prompt_cache_kwargs("primary", mode, primary_llm.model_code)
    )
    if mode != "off":
        primary = _wrap_with_routing(
            primary_llm, primary, mode=mode, agent_id=agent_id, temperature=temperature, max_tokens=max_tokens,
            escalation=escalation,
        )
    if fallback_llm is None:
        return primary
    try:
        fallback = _build_llm_leaf(
            fallback_llm,
            temperature=fallback_temperature,
            max_tokens=fallback_max_tokens,
            **_prompt_cache_kwargs("fallback", mode, fallback_llm.model_code),
        )
    except UnmappedProvider:
        return primary
    return lk_llm.FallbackAdapter([primary, fallback])


def build_stt(
    primary: ResolvedSpeech | None,
    fallback: ResolvedSpeech | None,
    language: str | None = None,
    *,
    strict: bool = False,
    fallback_language: str | None = None,
    fallback_mode: str | None = None,
    vad: silero.VAD | None = None,
) -> lk_stt.STT:
    if primary is None:
        raise UnmappedProvider("stt", "<none configured>")
    primary_leaf = _build_stt_leaf(primary, language, strict=strict)
    if fallback is None:
        return primary_leaf
    try:
        # fallback_language of "unknown" (the Agent Builder's own sentinel, meaning "automatic
        # language detection" per that field's own hint text) is now passed on as it is: the leaf
        # turns it into the vendor's own automatic value (Sarvam "unknown", Deepgram "multi", none
        # for the rest). Unset stays None, not primary's language, so the old default applies.
        resolved_fallback_language = fallback_language if fallback_language else None
        # `fallback_mode` (Agent.stt_fallback_mode) only applies to the FALLBACK leg — there is
        # no primary-STT equivalent field in the Agent Builder, by design (see stt-tab.tsx: it
        # lives in the Fallback STT's own "Advanced Configuration" block, next to
        # fallback_language/fallback_prompt).
        fallback_leaf = _build_stt_leaf(fallback, resolved_fallback_language, strict=strict, mode=fallback_mode)
    except UnmappedProvider:
        return primary_leaf
    # Real, confirmed bug this fixes: some STT vendors (e.g. openai.STT) don't support real
    # streaming at all (only one-shot batch recognition) — FallbackAdapter raises immediately at
    # construction time if handed a non-streaming STT with no way to fake streaming for it. Per
    # FallbackAdapter's own signature (confirmed via inspect.signature on the real installed
    # package), passing `vad=` makes it auto-wrap any non-streaming leg in a StreamAdapter (VAD
    # detects utterance boundaries, batch-recognizes each one) instead of crashing. Confirmed by
    # actually constructing FallbackAdapter([openai.STT(...)], vad=silero.VAD.load()) — it raises
    # without `vad=` and succeeds with it.
    return lk_stt.FallbackAdapter([primary_leaf, fallback_leaf], vad=vad)


def build_tts(
    primary: ResolvedSpeech | None,
    fallback: ResolvedSpeech | None,
    primary_voice_id: str | None = None,
    fallback_voice_id: str | None = None,
    *,
    speaking_rate: float | None = None,
    temperature: float | None = None,
    emotions: list[str] | None = None,
    fallback_language: str | None = None,
    instructions: str | None = None,
) -> lk_tts.TTS:
    if primary is None:
        raise UnmappedProvider("tts", "<none configured>")
    primary_leaf = _build_tts_leaf(
        primary, primary_voice_id, _TTSTuning(speaking_rate, temperature, emotions, instructions=instructions)
    )
    if fallback is None:
        return primary_leaf
    try:
        # Only fallback_language has its own distinct Agent Builder field (see tts-tab.tsx) —
        # speaking_rate/temperature/emotions apply to both legs identically, matching how the
        # tab presents them as one set of tuning knobs, not separate primary/fallback ones.
        fallback_leaf = _build_tts_leaf(
            fallback,
            fallback_voice_id,
            _TTSTuning(speaking_rate, temperature, emotions, fallback_language, instructions=instructions),
        )
    except UnmappedProvider:
        return primary_leaf
    return lk_tts.FallbackAdapter([primary_leaf, fallback_leaf])
