"""The REST-side STT and TTS clients (transcribe an uploaded clip, synthesize a preview, list a vendor's voices), built from a model
resolved from the Super Admin's registry (app/services/speech_resolver.py).

The model name and the API key come from the resolved model. Nothing is read from the server's own provider keys, and there is no fallback
to them. A client is built per use, so a key the Super Admin changes is picked up at once and no plaintext key is kept in a module cache.
The live call path builds LiveKit plugins from the same resolved models (app/livekit/provider_mapping.py).
"""

from __future__ import annotations

import uuid

from sqlalchemy.orm import Session

from app.providers.stt.base import STTProvider
from app.providers.stt.cartesia_stt import CartesiaSTT
from app.providers.stt.deepgram_stt import DeepgramSTT
from app.providers.stt.elevenlabs_stt import ElevenLabsSTT
from app.providers.stt.inworld_stt import InworldSTT
from app.providers.stt.openai_stt import OpenAISTT
from app.providers.stt.registry import CATALOG as STT_CATALOG
from app.providers.stt.sarvam_stt import SarvamSTT
from app.providers.stt.smallest_stt import SmallestSTT
from app.providers.stt.soniox_stt import SonioxSTT
from app.providers.tts import models
from app.providers.tts.base import TTSProvider
from app.providers.tts.cartesia_tts import CartesiaTTS
from app.providers.tts.deepgram_tts import DeepgramTTS
from app.providers.tts.elevenlabs_tts import ElevenLabsTTS
from app.providers.tts.fish_tts import FishTTS
from app.providers.tts.inworld_tts import InworldTTS
from app.providers.tts.openai_tts import OpenAITTS
from app.providers.tts.registry import CATALOG as TTS_CATALOG
from app.providers.tts.sarvam_tts import SarvamTTS
from app.providers.tts.soniox_tts import SonioxTTS
from app.services.speech_resolver import ResolvedSpeech, SpeechUnsupportedProvider, resolve_stt, resolve_tts


def _model(speech: ResolvedSpeech, default: str) -> str:
    """The registry's model name; the name the vendor branch always used only for a row marked "no model provided"."""
    return speech.model_code or default


def build_stt_provider(speech: ResolvedSpeech) -> STTProvider:
    pid, key = speech.version_code, speech.api_key
    label = STT_CATALOG.get(pid, {}).get("label", pid)
    if pid == "sarvam-saaras-v3":
        return SarvamSTT(pid, label, _model(speech, "saaras:v3"), key)
    if pid == "openai-gpt-4o-transcribe":
        return OpenAISTT(pid, label, _model(speech, "gpt-4o-transcribe"), key)
    if pid == "openai-mini-transcribe":
        return OpenAISTT(pid, label, _model(speech, "gpt-4o-mini-transcribe"), key)
    if pid == "openai-gpt-transcribe":
        return OpenAISTT(pid, label, _model(speech, "gpt-transcribe"), key)
    if pid == "openai-whisper-1":
        return OpenAISTT(pid, label, _model(speech, "whisper-1"), key)
    if pid == "inworld-stt-1":
        return InworldSTT(pid, label, key)
    if pid == "deepgram-nova-3":
        return DeepgramSTT(pid, label, _model(speech, "nova-3"), key)
    if pid == "cartesia-ink-whisper":
        return CartesiaSTT(pid, label, _model(speech, "ink-whisper"), key)
    if pid == "cartesia-ink-2":
        return CartesiaSTT(pid, label, _model(speech, "ink-2"), key)
    if pid == "elevenlabs-scribe":
        return ElevenLabsSTT(pid, label, key)
    if pid == "smallest-pulse":
        return SmallestSTT(pid, label, _model(speech, "pulse"), key)
    if pid == "soniox-realtime":
        return SonioxSTT(pid, label, key)
    # google-stt is not in the Super Admin's registry and takes a Google credential, not a stored key.
    raise SpeechUnsupportedProvider(f"The speech-to-text model '{pid}' is not supported by this application yet.", pid)


def build_tts_provider(speech: ResolvedSpeech) -> TTSProvider:
    pid, key = speech.version_code, speech.api_key
    label = TTS_CATALOG.get(pid, {}).get("label", pid)
    if pid == "openai-tts":
        return OpenAITTS(pid, label, _model(speech, models.OPENAI_TTS_MODEL), key)
    if pid == "openai-gpt-4o-mini-tts":
        return OpenAITTS(pid, label, _model(speech, models.OPENAI_MINI_TTS_MODEL), key)
    if pid == "openai-tts-hd":
        return OpenAITTS(pid, label, _model(speech, models.OPENAI_TTS_HD_MODEL), key)
    if pid == "elevenlabs":
        return ElevenLabsTTS(pid, label, key, _model(speech, models.ELEVENLABS_MODEL))
    if pid == "elevenlabs-v3":
        return ElevenLabsTTS(pid, label, key, _model(speech, models.ELEVENLABS_V3_MODEL))
    if pid == "elevenlabs-v4":
        return ElevenLabsTTS(pid, label, key, _model(speech, models.ELEVENLABS_V4_TURBO_MODEL))
    if pid == "cartesia-sonic":
        return CartesiaTTS(pid, label, _model(speech, models.CARTESIA_MODEL), key)
    if pid == "inworld-tts-1":
        return InworldTTS(pid, label, key, _model(speech, models.INWORLD_MODEL))
    if pid == "inworld-tts-2":
        return InworldTTS(pid, label, key, _model(speech, models.INWORLD_TTS2_MODEL))
    if pid == "deepgram-aura":
        return DeepgramTTS(pid, label, _model(speech, "aura-2-thalia-en"), key)
    if pid == "sarvam-bulbul":
        return SarvamTTS(pid, label, _model(speech, models.SARVAM_MODEL), key)
    if pid == "sarvam-bulbul-v4":
        return SarvamTTS(pid, label, _model(speech, models.SARVAM_V4_MODEL), key)
    if pid == "fish-audio-s2":
        return FishTTS(pid, label, key, _model(speech, models.FISH_MODEL))
    if pid == "soniox-tts":
        return SonioxTTS(pid, label, _model(speech, models.SONIOX_MODEL), key)
    # google-tts is not in the Super Admin's registry and takes a Google credential, not a stored key.
    raise SpeechUnsupportedProvider(f"The text-to-speech model '{pid}' is not supported by this application yet.", pid)


def get_stt_provider(db: Session, tenant_id: uuid.UUID, version_code: str | None) -> STTProvider:
    """The client for `version_code` as saved on an agent of `tenant_id`. Raises a SpeechResolveError subclass (a ProviderNotConfigured)
    when it is not allocated to the company, has no usable key, or is not supported."""
    return build_stt_provider(resolve_stt(db, tenant_id, version_code))


def get_tts_provider(db: Session, tenant_id: uuid.UUID, version_code: str | None) -> TTSProvider:
    return build_tts_provider(resolve_tts(db, tenant_id, version_code))
